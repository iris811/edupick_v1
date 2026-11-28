import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  InvoicePaidMethod,
  InvoiceStatus,
  MessageKind,
  Prisma,
  RosterStudentStatus,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MessagingService, DispatchItem } from '../messaging/messaging.service';
import { invoiceMessage, noticeMessage } from '../messaging/message-templates';
import { normalizePhone } from '../messaging/messaging.types';
import { isDueForAutoReminder } from './auto-remind';
import {
  AutoRemindSettingsDto,
  BankAccountDto,
  GenerateInvoicesDto,
  RosterStudentInputDto,
  SendBroadcastDto,
  UpdateInvoiceDto,
  UpdateRosterStudentDto,
} from './dto/studio.dto';

const studentInclude = {
  class: { select: { id: true, name: true, monthlyFee: true } },
} satisfies Prisma.RosterStudentInclude;

const invoiceInclude = {
  student: {
    select: {
      id: true,
      name: true,
      parentName: true,
      parentPhone: true,
      status: true,
      class: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.InvoiceInclude;

function newPayToken() {
  return randomBytes(18).toString('base64url');
}

function parseDueDate(value?: string) {
  if (!value) return null;
  // 'YYYY-MM-DD'는 한국 시간 자정으로 해석
  const date = value.length === 10 ? new Date(`${value}T00:00:00+09:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) throw new BadRequestException('납부기한 형식이 올바르지 않습니다.');
  return date;
}

@Injectable()
export class StudioService {
  private readonly logger = new Logger(StudioService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
  ) {}

  // ─── 공통 ────────────────────────────────────────────

  messagingStatus() {
    return this.messaging.status();
  }

  async listAcademies(userId: string) {
    const academies = await this.prisma.academy.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        phone: true,
        bankName: true,
        bankAccount: true,
        bankHolder: true,
        autoRemindEnabled: true,
        autoRemindDaysAfterDue: true,
        autoRemindRepeat: true,
        classes: {
          where: { status: { not: 'CLOSED' } },
          select: { id: true, name: true, monthlyFee: true },
          orderBy: { createdAt: 'asc' },
        },
        _count: { select: { rosterStudents: { where: { status: RosterStudentStatus.ACTIVE } } } },
      },
    });

    return academies.map(({ _count, ...academy }) => ({
      ...academy,
      activeStudentCount: _count.rosterStudents,
      hasBankAccount: Boolean(academy.bankName && academy.bankAccount && academy.bankHolder),
    }));
  }

  private async assertAcademy(userId: string, academyId: string) {
    const academy = await this.prisma.academy.findUnique({
      where: { id: academyId },
      select: {
        id: true,
        name: true,
        ownerId: true,
        bankName: true,
        bankAccount: true,
        bankHolder: true,
      },
    });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없습니다.');
    if (academy.ownerId !== userId) throw new ForbiddenException('이 학원에 대한 권한이 없습니다.');
    return academy;
  }

  private async assertClassInAcademy(academyId: string, classId?: string | null) {
    if (!classId) return;
    const found = await this.prisma.class.findFirst({ where: { id: classId, academyId }, select: { id: true } });
    if (!found) throw new BadRequestException('해당 학원의 반이 아닙니다.');
  }

  async updateBankAccount(userId: string, academyId: string, dto: BankAccountDto) {
    await this.assertAcademy(userId, academyId);
    return this.prisma.academy.update({
      where: { id: academyId },
      data: {
        bankName: dto.bankName.trim(),
        bankAccount: dto.bankAccount.trim(),
        bankHolder: dto.bankHolder.trim(),
      },
      select: { id: true, bankName: true, bankAccount: true, bankHolder: true },
    });
  }

  async updateAutoRemind(userId: string, academyId: string, dto: AutoRemindSettingsDto) {
    await this.assertAcademy(userId, academyId);
    return this.prisma.academy.update({
      where: { id: academyId },
      data: {
        autoRemindEnabled: dto.enabled,
        autoRemindDaysAfterDue: dto.daysAfterDue,
        autoRemindRepeat: dto.repeatWeekly,
      },
      select: { id: true, autoRemindEnabled: true, autoRemindDaysAfterDue: true, autoRemindRepeat: true },
    });
  }

  // ─── 원생 명단 ───────────────────────────────────────

  async listStudents(userId: string, academyId: string) {
    await this.assertAcademy(userId, academyId);
    const students = await this.prisma.rosterStudent.findMany({
      where: { academyId },
      include: studentInclude,
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });
    return students.map((student) => ({
      ...student,
      effectiveFee: student.monthlyFee ?? student.class?.monthlyFee ?? null,
    }));
  }

  async createStudents(userId: string, academyId: string, inputs: RosterStudentInputDto[]) {
    await this.assertAcademy(userId, academyId);

    const classIds = new Set(
      (
        await this.prisma.class.findMany({ where: { academyId }, select: { id: true } })
      ).map((item) => item.id),
    );
    const existing = await this.prisma.rosterStudent.findMany({
      where: { academyId, status: { not: RosterStudentStatus.LEFT } },
      select: { name: true, parentPhone: true },
    });
    const seen = new Set(existing.map((item) => `${item.name}|${item.parentPhone}`));

    const failed: Array<{ row: number; name: string; reason: string }> = [];
    const toCreate: Prisma.RosterStudentCreateManyInput[] = [];

    inputs.forEach((input, index) => {
      const name = input.name.trim();
      const phone = normalizePhone(input.parentPhone);
      if (!phone) {
        failed.push({ row: index + 1, name, reason: '휴대폰 번호 형식이 올바르지 않습니다.' });
        return;
      }
      if (input.classId && !classIds.has(input.classId)) {
        failed.push({ row: index + 1, name, reason: '해당 학원의 반이 아닙니다.' });
        return;
      }
      const key = `${name}|${phone}`;
      if (seen.has(key)) {
        failed.push({ row: index + 1, name, reason: '이미 등록된 원생입니다.' });
        return;
      }
      seen.add(key);
      toCreate.push({
        academyId,
        name,
        parentName: input.parentName?.trim() || null,
        parentPhone: phone,
        classId: input.classId ?? null,
        monthlyFee: input.monthlyFee ?? null,
        memo: input.memo?.trim() || null,
      });
    });

    const result = toCreate.length
      ? await this.prisma.rosterStudent.createMany({ data: toCreate })
      : { count: 0 };

    return { created: result.count, failed };
  }

  private async loadOwnedStudent(userId: string, studentId: string) {
    const student = await this.prisma.rosterStudent.findUnique({
      where: { id: studentId },
      include: { academy: { select: { ownerId: true } } },
    });
    if (!student) throw new NotFoundException('원생을 찾을 수 없습니다.');
    if (student.academy.ownerId !== userId) throw new ForbiddenException('권한이 없습니다.');
    return student;
  }

  async updateStudent(userId: string, studentId: string, dto: UpdateRosterStudentDto) {
    const student = await this.loadOwnedStudent(userId, studentId);

    let parentPhone: string | undefined;
    if (dto.parentPhone !== undefined) {
      const normalized = normalizePhone(dto.parentPhone);
      if (!normalized) throw new BadRequestException('휴대폰 번호 형식이 올바르지 않습니다.');
      parentPhone = normalized;
    }
    if (dto.classId) await this.assertClassInAcademy(student.academyId, dto.classId);

    return this.prisma.rosterStudent.update({
      where: { id: studentId },
      data: {
        name: dto.name?.trim(),
        parentName: dto.parentName === undefined ? undefined : dto.parentName.trim() || null,
        parentPhone,
        classId: dto.classId === undefined ? undefined : dto.classId,
        monthlyFee: dto.monthlyFee === undefined ? undefined : dto.monthlyFee,
        memo: dto.memo === undefined ? undefined : dto.memo.trim() || null,
        status: dto.status,
      },
      include: studentInclude,
    });
  }

  /** 청구 이력이 있으면 '퇴원' 처리, 없으면 완전 삭제 */
  async removeStudent(userId: string, studentId: string) {
    await this.loadOwnedStudent(userId, studentId);
    const invoiceCount = await this.prisma.invoice.count({ where: { studentId } });
    if (invoiceCount > 0) {
      await this.prisma.rosterStudent.update({
        where: { id: studentId },
        data: { status: RosterStudentStatus.LEFT },
      });
      return { result: 'archived' as const };
    }
    await this.prisma.rosterStudent.delete({ where: { id: studentId } });
    return { result: 'deleted' as const };
  }

  // ─── 청구 / 수납 ─────────────────────────────────────

  async listInvoices(userId: string, academyId: string, month: string) {
    const academy = await this.assertAcademy(userId, academyId);

    const [invoices, activeStudents] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { academyId, billingMonth: month },
        include: invoiceInclude,
        orderBy: [{ status: 'asc' }, { student: { name: 'asc' } }],
      }),
      this.prisma.rosterStudent.findMany({
        where: { academyId, status: RosterStudentStatus.ACTIVE },
        select: { id: true, name: true, monthlyFee: true, class: { select: { monthlyFee: true } } },
      }),
    ]);

    const billed = new Set(invoices.map((invoice) => invoice.studentId));
    const notBilled = activeStudents
      .filter((student) => !billed.has(student.id))
      .map((student) => ({
        id: student.id,
        name: student.name,
        fee: student.monthlyFee ?? student.class?.monthlyFee ?? null,
      }));

    const live = invoices.filter((invoice) => invoice.status !== InvoiceStatus.CANCELLED);
    const sum = (status?: InvoiceStatus) =>
      live
        .filter((invoice) => !status || invoice.status === status)
        .reduce((total, invoice) => total + invoice.amount, 0);

    return {
      month,
      academy: {
        id: academy.id,
        name: academy.name,
        hasBankAccount: Boolean(academy.bankName && academy.bankAccount && academy.bankHolder),
      },
      summary: {
        count: live.length,
        paidCount: live.filter((invoice) => invoice.status === InvoiceStatus.PAID).length,
        reportedCount: live.filter((invoice) => invoice.status === InvoiceStatus.REPORTED).length,
        unpaidCount: live.filter((invoice) => invoice.status === InvoiceStatus.UNPAID).length,
        totalAmount: sum(),
        paidAmount: sum(InvoiceStatus.PAID),
        outstandingAmount: sum() - sum(InvoiceStatus.PAID),
      },
      invoices: invoices.map((invoice) => ({ ...invoice, payUrl: this.messaging.payUrl(invoice.payToken) })),
      notBilled,
    };
  }

  async generateInvoices(userId: string, academyId: string, dto: GenerateInvoicesDto) {
    await this.assertAcademy(userId, academyId);
    const dueDate = parseDueDate(dto.dueDate);

    const students = await this.prisma.rosterStudent.findMany({
      where: { academyId, status: RosterStudentStatus.ACTIVE },
      select: {
        id: true,
        name: true,
        monthlyFee: true,
        class: { select: { monthlyFee: true } },
        invoices: { where: { billingMonth: dto.month }, select: { id: true } },
      },
    });

    const skippedNoFee: string[] = [];
    let alreadyExists = 0;
    const rows: Prisma.InvoiceCreateManyInput[] = [];

    for (const student of students) {
      if (student.invoices.length > 0) {
        alreadyExists += 1;
        continue;
      }
      const amount = student.monthlyFee ?? student.class?.monthlyFee ?? 0;
      if (!amount) {
        skippedNoFee.push(student.name);
        continue;
      }
      rows.push({
        academyId,
        studentId: student.id,
        billingMonth: dto.month,
        amount,
        dueDate,
        payToken: newPayToken(),
      });
    }

    // skipDuplicates: 동시에 두 번 눌러도 (studentId, billingMonth) unique로 중복 생성 방지
    const created = rows.length
      ? await this.prisma.invoice.createMany({ data: rows, skipDuplicates: true })
      : { count: 0 };

    let sendResult: Awaited<ReturnType<StudioService['sendInvoiceMessages']>> | null = null;
    if (dto.send && created.count > 0) {
      const createdIds = await this.prisma.invoice.findMany({
        where: { academyId, billingMonth: dto.month, payToken: { in: rows.map((row) => row.payToken) } },
        select: { id: true },
      });
      sendResult = await this.sendInvoiceMessages(userId, createdIds.map((item) => item.id), 'invoice');
    }

    return { created: created.count, alreadyExists, skippedNoFee, send: sendResult };
  }

  async sendInvoiceMessages(userId: string, invoiceIds: string[], mode: 'invoice' | 'reminder') {
    return this.deliverInvoiceMessages(invoiceIds, mode, { ownerId: userId });
  }

  /**
   * 자동 독촉(매일 10시, AutoRemindService가 호출). 자동 독촉이 켜져 있고 계좌가 있는 학원의
   * 미납 청구서 중 규칙(isDueForAutoReminder)에 맞는 것만 보낸다.
   */
  async runAutoReminders(now = new Date()) {
    const candidates = await this.prisma.invoice.findMany({
      where: {
        status: InvoiceStatus.UNPAID,
        sentAt: { not: null },
        dueDate: { not: null, lte: now },
        academy: { autoRemindEnabled: true, bankAccount: { not: null }, bankName: { not: null }, bankHolder: { not: null } },
      },
      select: {
        id: true,
        status: true,
        sentAt: true,
        dueDate: true,
        lastRemindedAt: true,
        autoRemindCount: true,
        academy: { select: { autoRemindEnabled: true, autoRemindDaysAfterDue: true, autoRemindRepeat: true } },
      },
    });
    const due = candidates.filter((invoice) => isDueForAutoReminder(invoice, invoice.academy, now)).map((invoice) => invoice.id);
    if (due.length === 0) return { checked: candidates.length, sent: 0, failed: [], skipped: [] };

    const result = await this.deliverInvoiceMessages(due, 'reminder', { auto: true });
    this.logger.log(`자동 독촉: 대상 ${due.length}건, 발송 ${result.sent}건, 실패 ${result.failed.length}건`);
    return { checked: candidates.length, ...result };
  }

  private async deliverInvoiceMessages(
    invoiceIds: string[],
    mode: 'invoice' | 'reminder',
    options: { ownerId?: string; auto?: boolean },
  ) {
    const invoices = await this.prisma.invoice.findMany({
      where: { id: { in: invoiceIds } },
      include: {
        student: { select: { id: true, name: true, parentPhone: true } },
        academy: { select: { id: true, name: true, ownerId: true, bankName: true, bankAccount: true, bankHolder: true } },
      },
    });

    if (invoices.length !== new Set(invoiceIds).size) throw new NotFoundException('일부 청구서를 찾을 수 없습니다.');
    if (options.ownerId && invoices.some((invoice) => invoice.academy.ownerId !== options.ownerId)) {
      throw new ForbiddenException('권한이 없는 청구서가 포함되어 있습니다.');
    }
    const missingBank = invoices.find(
      (invoice) => !(invoice.academy.bankName && invoice.academy.bankAccount && invoice.academy.bankHolder),
    );
    if (missingBank) {
      throw new BadRequestException(`${missingBank.academy.name}의 입금 계좌를 먼저 등록해 주세요.`);
    }

    const reminder = mode === 'reminder';
    const templateId = this.messaging.templateId(reminder ? 'REMINDER' : 'INVOICE');
    const kind = reminder ? MessageKind.REMINDER : MessageKind.INVOICE;

    const skipped: Array<{ invoiceId: string; name: string; reason: string }> = [];
    const byAcademy = new Map<string, DispatchItem[]>();

    for (const invoice of invoices) {
      if (invoice.status !== InvoiceStatus.UNPAID) {
        skipped.push({
          invoiceId: invoice.id,
          name: invoice.student.name,
          reason: invoice.status === InvoiceStatus.REPORTED ? '학부모가 입금 완료를 알렸습니다.' : '이미 처리된 청구입니다.',
        });
        continue;
      }
      const phone = normalizePhone(invoice.student.parentPhone);
      if (!phone) {
        skipped.push({ invoiceId: invoice.id, name: invoice.student.name, reason: '연락처가 올바르지 않습니다.' });
        continue;
      }
      const content = invoiceMessage(
        {
          academyName: invoice.academy.name,
          studentName: invoice.student.name,
          billingMonth: invoice.billingMonth,
          amount: invoice.amount,
          dueDate: invoice.dueDate,
          payUrl: this.messaging.payUrl(invoice.payToken),
        },
        reminder,
      );
      const items = byAcademy.get(invoice.academyId) ?? [];
      items.push({
        kind,
        studentId: invoice.student.id,
        invoiceId: invoice.id,
        message: {
          to: phone,
          text: content.smsText,
          subject: content.subject,
          alimtalk: templateId ? { templateId, variables: content.variables } : undefined,
        },
      });
      byAcademy.set(invoice.academyId, items);
    }

    const sentIds: string[] = [];
    const failed: Array<{ invoiceId: string; error?: string }> = [];

    for (const [academyId, items] of byAcademy) {
      const outcomes = await this.messaging.dispatch(academyId, items);
      for (const outcome of outcomes) {
        if (outcome.ok) sentIds.push(outcome.item.invoiceId!);
        else failed.push({ invoiceId: outcome.item.invoiceId!, error: outcome.error });
      }
    }

    if (sentIds.length) {
      const now = new Date();
      await this.prisma.invoice.updateMany({
        where: { id: { in: sentIds } },
        data: reminder
          ? {
              lastRemindedAt: now,
              remindCount: { increment: 1 },
              ...(options.auto ? { autoRemindCount: { increment: 1 } } : {}),
            }
          : { sentAt: now },
      });
    }

    return { sent: sentIds.length, failed, skipped };
  }

  async updateInvoice(userId: string, invoiceId: string, dto: UpdateInvoiceDto) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { academy: { select: { ownerId: true } } },
    });
    if (!invoice) throw new NotFoundException('청구서를 찾을 수 없습니다.');
    if (invoice.academy.ownerId !== userId) throw new ForbiddenException('권한이 없습니다.');

    const data: Prisma.InvoiceUpdateInput = {};

    if (dto.amount !== undefined) {
      if (invoice.status === InvoiceStatus.PAID) throw new BadRequestException('완납된 청구는 금액을 바꿀 수 없습니다.');
      data.amount = dto.amount;
    }

    if (dto.status === InvoiceStatus.PAID) {
      data.status = InvoiceStatus.PAID;
      data.paidAt = invoice.paidAt ?? new Date();
      data.paidMethod = dto.paidMethod ?? invoice.paidMethod ?? InvoicePaidMethod.BANK_TRANSFER;
    } else if (dto.status === InvoiceStatus.UNPAID) {
      data.status = InvoiceStatus.UNPAID;
      data.paidAt = null;
      data.paidMethod = null;
      data.reportedAt = null;
    } else if (dto.status) {
      data.status = dto.status;
    } else if (dto.paidMethod) {
      data.paidMethod = dto.paidMethod;
    }

    return this.prisma.invoice.update({ where: { id: invoiceId }, data, include: invoiceInclude });
  }

  // ─── 공지 ────────────────────────────────────────────

  async sendBroadcast(userId: string, academyId: string, dto: SendBroadcastDto) {
    const academy = await this.assertAcademy(userId, academyId);
    await this.assertClassInAcademy(academyId, dto.classId);

    const students = await this.prisma.rosterStudent.findMany({
      where: { academyId, status: RosterStudentStatus.ACTIVE, ...(dto.classId ? { classId: dto.classId } : {}) },
      select: { id: true, parentPhone: true },
    });

    // 형제·자매는 같은 학부모 번호로 한 번만 발송
    const recipients = new Map<string, string>();
    let invalid = 0;
    for (const student of students) {
      const phone = normalizePhone(student.parentPhone);
      if (!phone) invalid += 1;
      else if (!recipients.has(phone)) recipients.set(phone, student.id);
    }
    if (recipients.size === 0) throw new BadRequestException('발송할 재원생 연락처가 없습니다.');

    const title = dto.title.trim();
    const contentText = dto.content.trim();
    const broadcast = await this.prisma.broadcast.create({
      data: { academyId, classId: dto.classId ?? null, senderId: userId, title, content: contentText },
    });

    const content = noticeMessage({ academyName: academy.name, title, content: contentText });
    const templateId = this.messaging.templateId('NOTICE');
    const outcomes = await this.messaging.dispatch(
      academyId,
      [...recipients].map(([phone, studentId]) => ({
        kind: MessageKind.ANNOUNCEMENT,
        studentId,
        broadcastId: broadcast.id,
        message: {
          to: phone,
          text: content.smsText,
          subject: content.subject,
          alimtalk: templateId ? { templateId, variables: content.variables } : undefined,
        },
      })),
    );

    const sent = outcomes.filter((outcome) => outcome.ok).length;
    await this.prisma.broadcast.update({ where: { id: broadcast.id }, data: { recipientCount: sent } });

    return { broadcastId: broadcast.id, sent, failed: outcomes.length - sent, skippedInvalidPhone: invalid };
  }

  async listBroadcasts(userId: string, academyId: string) {
    await this.assertAcademy(userId, academyId);
    const broadcasts = await this.prisma.broadcast.findMany({
      where: { academyId },
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        class: { select: { id: true, name: true } },
        messages: { select: { status: true } },
      },
    });
    return broadcasts.map(({ messages, ...broadcast }) => ({
      ...broadcast,
      sentCount: messages.filter((message) => message.status === 'SENT').length,
      failedCount: messages.filter((message) => message.status === 'FAILED').length,
    }));
  }

  async listMessages(userId: string, academyId: string) {
    await this.assertAcademy(userId, academyId);
    return this.prisma.messageLog.findMany({
      where: { academyId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { student: { select: { id: true, name: true } } },
    });
  }

  // ─── 학부모 공개 결제 안내 (로그인 없음) ─────────────

  async getPublicInvoice(token: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { payToken: token },
      include: {
        student: { select: { name: true } },
        academy: { select: { name: true, phone: true, bankName: true, bankAccount: true, bankHolder: true } },
      },
    });
    if (!invoice || invoice.status === InvoiceStatus.CANCELLED) {
      throw new NotFoundException('결제 안내를 찾을 수 없습니다.');
    }
    return {
      academy: invoice.academy,
      studentName: invoice.student.name,
      billingMonth: invoice.billingMonth,
      amount: invoice.amount,
      dueDate: invoice.dueDate,
      status: invoice.status,
      reportedAt: invoice.reportedAt,
      depositorName: invoice.depositorName,
      paidAt: invoice.paidAt,
    };
  }

  async reportDeposit(token: string, depositorName: string) {
    const invoice = await this.prisma.invoice.findUnique({ where: { payToken: token } });
    if (!invoice || invoice.status === InvoiceStatus.CANCELLED) {
      throw new NotFoundException('결제 안내를 찾을 수 없습니다.');
    }
    if (invoice.status === InvoiceStatus.PAID) return this.getPublicInvoice(token);

    await this.prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: InvoiceStatus.REPORTED, reportedAt: new Date(), depositorName: depositorName.trim() },
    });
    return this.getPublicInvoice(token);
  }
}
