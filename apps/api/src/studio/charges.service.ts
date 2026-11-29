import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InvoiceStatus, Prisma, RosterStudentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AcademyAccessService } from './academy-access.service';
import { CreateChargeDto } from './dto/studio.dto';
import { invoiceInclude, newPayToken, parseDueDate, StudioService } from './studio.service';

/** 한국 시간 기준 이번 달 'YYYY-MM' (추가 청구 청구서의 billingMonth) */
function kstMonth(now = new Date()) {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

/**
 * 일회성 추가 청구(대회비·유니폼비·심사비). 원생마다 청구서(Invoice)를 chargeKey = Charge.id로 만들어
 * 입금 확인·입금자명 확인·발송 실패·독촉·자동 독촉을 월 수강료와 같은 방식으로 쓴다.
 */
@Injectable()
export class ChargesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AcademyAccessService,
    private readonly studio: StudioService,
  ) {}

  private async assertAcademy(userId: string, academyId: string) {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { ownerId: true } });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없습니다.');
    await this.access.assert(userId, academyId, 'MANAGER');
  }

  private async loadOwnedCharge(userId: string, chargeId: string) {
    const charge = await this.prisma.charge.findUnique({ where: { id: chargeId }, include: { academy: { select: { ownerId: true } } } });
    if (!charge) throw new NotFoundException('추가 청구를 찾을 수 없습니다.');
    await this.access.assert(userId, charge.academyId, 'MANAGER');
    return charge;
  }

  async create(userId: string, academyId: string, dto: CreateChargeDto) {
    await this.assertAcademy(userId, academyId);
    const dueDate = parseDueDate(dto.dueDate);

    let where: Prisma.RosterStudentWhereInput;
    if (dto.studentIds?.length) {
      // 직접 고르면 휴원생도 넣을 수 있다(대회에 나가는 휴원생 등). 퇴원생은 뺀다
      where = { academyId, id: { in: dto.studentIds }, status: { not: RosterStudentStatus.LEFT } };
    } else if (dto.classId) {
      const klass = await this.prisma.class.findFirst({ where: { id: dto.classId, academyId }, select: { id: true } });
      if (!klass) throw new BadRequestException('해당 학원의 반이 아닙니다.');
      where = { academyId, classId: dto.classId, status: RosterStudentStatus.ACTIVE };
    } else {
      where = { academyId, status: RosterStudentStatus.ACTIVE };
    }
    const students = await this.prisma.rosterStudent.findMany({ where, select: { id: true }, orderBy: { name: 'asc' } });
    if (dto.studentIds?.length && students.length !== new Set(dto.studentIds).size) {
      throw new BadRequestException('청구할 수 없는 원생이 포함되어 있어요(다른 학원이거나 퇴원).');
    }
    if (students.length === 0) throw new BadRequestException('청구할 원생이 없어요.');

    const overrides = new Map((dto.overrides ?? []).map((item) => [item.studentId, item.amount] as [string, number]));
    const amountOf = (studentId: string) => overrides.get(studentId) ?? dto.amount;
    const billed = students.filter((student) => amountOf(student.id) > 0);
    if (billed.length === 0) throw new BadRequestException('금액이 0원인 원생만 있어요.');

    const month = kstMonth();
    const title = dto.title.trim();
    const charge = await this.prisma.$transaction(async (tx) => {
      const created = await tx.charge.create({
        data: { academyId, title, amount: dto.amount, dueDate, classId: dto.studentIds?.length ? null : dto.classId ?? null },
      });
      await tx.invoice.createMany({
        data: billed.map((student) => ({
          academyId,
          studentId: student.id,
          billingMonth: month,
          chargeKey: created.id,
          chargeId: created.id,
          title,
          amount: amountOf(student.id),
          baseAmount: dto.amount,
          adjustmentNote: amountOf(student.id) !== dto.amount ? '원생별 금액' : null,
          dueDate,
          payToken: newPayToken(),
        })),
      });
      return created;
    });

    let send = null;
    if (dto.send ?? true) {
      const ids = await this.prisma.invoice.findMany({ where: { chargeId: charge.id }, select: { id: true } });
      send = await this.studio.sendInvoiceMessages(userId, ids.map((item) => item.id), 'invoice');
    }
    return { chargeId: charge.id, created: billed.length, zeroAmount: students.length - billed.length, send };
  }

  /** 추가 청구 목록(최근 순)과 항목별 납부 현황 */
  async list(userId: string, academyId: string) {
    await this.assertAcademy(userId, academyId);
    const charges = await this.prisma.charge.findMany({
      where: { academyId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { invoices: { select: { status: true, amount: true, lastSendFailedAt: true } } },
    });
    return charges.map(({ invoices, ...charge }) => {
      const live = invoices.filter((invoice) => invoice.status !== InvoiceStatus.CANCELLED);
      const count = (status: InvoiceStatus) => live.filter((invoice) => invoice.status === status).length;
      const total = live.reduce((sum, invoice) => sum + invoice.amount, 0);
      const paid = live.filter((invoice) => invoice.status === InvoiceStatus.PAID).reduce((sum, invoice) => sum + invoice.amount, 0);
      return {
        ...charge,
        count: live.length,
        paidCount: count(InvoiceStatus.PAID),
        reportedCount: count(InvoiceStatus.REPORTED),
        unpaidCount: count(InvoiceStatus.UNPAID),
        failedCount: live.filter((invoice) => invoice.status === InvoiceStatus.UNPAID && invoice.lastSendFailedAt).length,
        totalAmount: total,
        paidAmount: paid,
        outstandingAmount: total - paid,
        cancelled: live.length === 0,
      };
    });
  }

  /** 한 항목의 원생별 청구서(수납 화면의 줄과 같은 모양) */
  async detail(userId: string, chargeId: string) {
    const charge = await this.loadOwnedCharge(userId, chargeId);
    const invoices = await this.prisma.invoice.findMany({
      where: { chargeId },
      include: invoiceInclude,
      orderBy: [{ status: 'asc' }, { student: { name: 'asc' } }],
    });
    const { academy: _academy, ...rest } = charge;
    return { charge: rest, invoices: invoices.map((invoice) => this.studio.presentInvoice(invoice)) };
  }

  /** 미납 청구만 취소한다. 입금 알림·완납은 그대로 둔다 */
  async cancel(userId: string, chargeId: string) {
    await this.loadOwnedCharge(userId, chargeId);
    const cancelled = await this.prisma.invoice.updateMany({
      where: { chargeId, status: InvoiceStatus.UNPAID },
      data: { status: InvoiceStatus.CANCELLED },
    });
    const kept = await this.prisma.invoice.count({ where: { chargeId, status: { in: [InvoiceStatus.PAID, InvoiceStatus.REPORTED] } } });
    return { cancelled: cancelled.count, kept };
  }
}
