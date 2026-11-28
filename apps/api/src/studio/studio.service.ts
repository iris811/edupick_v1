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
import { ALIMTALK_TEMPLATES, invoiceMessage, noticeMessage, TemplateMessage } from '../messaging/message-templates';
import { classChangeTemplate } from './class-change';
import { friendlySendError, normalizePhone } from '../messaging/messaging.types';
import { draftInvoices, nextMonthStartKst } from './billing-calc';
import { depositorMatches } from './depositor-match';
import { isDueForAutoReminder } from './auto-remind';
import {
  AutoRemindSettingsDto,
  BankAccountDto,
  SiblingDiscountDto,
  GenerateInvoicesDto,
  RosterStudentInputDto,
  SendBroadcastDto,
  UpdateInvoiceDto,
  UpdateRosterStudentDto,
} from './dto/studio.dto';

const studentInclude = {
  class: { select: { id: true, name: true, monthlyFee: true } },
} satisfies Prisma.RosterStudentInclude;

/** 월 수강료 청구서의 chargeKey(추가 청구는 Charge.id) */
export const TUITION = 'TUITION';

export const invoiceInclude = {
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

export function newPayToken() {
  return randomBytes(18).toString('base64url');
}

export function parseDueDate(value?: string) {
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
  /** 웹 미리보기가 서버와 같은 문구를 쓰도록 템플릿 본문을 내려준다 */
  messagingTemplates() {
    const status = this.messaging.status();
    return { alimtalkEnabled: status.alimtalkEnabled, approved: status.templates, templates: ALIMTALK_TEMPLATES };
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
        siblingDiscountType: true,
        siblingDiscountValue: true,
        isDemo: true,
        seatOfferMode: true,
        seatOfferHours: true,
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

  async updateSiblingDiscount(userId: string, academyId: string, dto: SiblingDiscountDto) {
    await this.assertAcademy(userId, academyId);
    if (dto.type === 'PERCENT' && dto.value > 100) throw new BadRequestException('할인율은 100%를 넘을 수 없습니다.');
    const enabled = Boolean(dto.type && dto.value > 0);
    return this.prisma.academy.update({
      where: { id: academyId },
      data: { siblingDiscountType: enabled ? dto.type : null, siblingDiscountValue: enabled ? dto.value : 0 },
      select: { id: true, siblingDiscountType: true, siblingDiscountValue: true },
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
        startDate: input.startDate ? parseDueDate(input.startDate) : null,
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

  /**
   * 발송 실패 화면에서 학부모 번호를 바로 고친다. 같은 번호를 쓰던 형제(퇴원생 제외)도 함께 바꾼다.
   * 돌려주는 names로 화면에서 ‘형제 n명도 함께 바뀌었어요’를 알린다.
   */
  async fixParentPhone(userId: string, studentId: string, rawPhone: string) {
    const student = await this.loadOwnedStudent(userId, studentId);
    const phone = normalizePhone(rawPhone);
    if (!phone) throw new BadRequestException('휴대폰 번호 형식이 올바르지 않습니다.');
    const family = await this.prisma.rosterStudent.findMany({
      where: {
        academyId: student.academyId,
        OR: [{ id: studentId }, { parentPhone: student.parentPhone, status: { not: RosterStudentStatus.LEFT } }],
      },
      select: { id: true, name: true },
    });
    await this.prisma.rosterStudent.updateMany({ where: { id: { in: family.map((item) => item.id) } }, data: { parentPhone: phone } });
    return { parentPhone: phone, names: family.map((item) => item.name) };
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
        startDate: dto.startDate === undefined ? undefined : dto.startDate ? parseDueDate(dto.startDate) : null,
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
        where: { academyId, billingMonth: month, chargeKey: TUITION },
        include: invoiceInclude,
        orderBy: [{ status: 'asc' }, { student: { name: 'asc' } }],
      }),
      this.prisma.rosterStudent.findMany({
        where: { academyId, status: RosterStudentStatus.ACTIVE },
        select: { id: true, name: true, monthlyFee: true, startDate: true, class: { select: { monthlyFee: true } } },
      }),
    ]);

    const billed = new Set(invoices.map((invoice) => invoice.studentId));
    const monthEnd = nextMonthStartKst(month);
    const notBilled = activeStudents
      .filter((student) => !billed.has(student.id))
      .map((student) => ({
        id: student.id,
        name: student.name,
        fee: student.monthlyFee ?? student.class?.monthlyFee ?? null,
        startDate: student.startDate,
        // 수업 시작일이 다음 달 이후면 이번 달은 청구하지 않는다
        startsLater: Boolean(student.startDate && student.startDate >= monthEnd),
      }));

    const live = invoices.filter((invoice) => invoice.status !== InvoiceStatus.CANCELLED);
    // 추가 청구(대회비 등)는 달과 상관없이 아직 끝나지 않은 것만 따로 센다
    const extraOpen = await this.prisma.invoice.findMany({
      where: { academyId, chargeId: { not: null }, status: { in: [InvoiceStatus.UNPAID, InvoiceStatus.REPORTED] } },
      select: { status: true, amount: true, lastSendFailedAt: true },
    });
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
        failedCount: live.filter((invoice) => invoice.status === InvoiceStatus.UNPAID && invoice.lastSendFailedAt).length,
        totalAmount: sum(),
        paidAmount: sum(InvoiceStatus.PAID),
        outstandingAmount: sum() - sum(InvoiceStatus.PAID),
      },
      extras: {
        unpaidCount: extraOpen.filter((invoice) => invoice.status === InvoiceStatus.UNPAID).length,
        reportedCount: extraOpen.filter((invoice) => invoice.status === InvoiceStatus.REPORTED).length,
        failedCount: extraOpen.filter((invoice) => invoice.status === InvoiceStatus.UNPAID && invoice.lastSendFailedAt).length,
        outstandingAmount: extraOpen.reduce((total, invoice) => total + invoice.amount, 0),
      },
      invoices: invoices.map((invoice) => this.presentInvoice(invoice)),
      notBilled,
    };
  }

  /** 강사 화면용 청구서: 결제 링크와 ‘이름 다름’ 표시를 붙인다 */
  presentInvoice<T extends { payToken: string; status: InvoiceStatus; depositorName: string | null; student: { name: string; parentName: string | null } }>(
    invoice: T,
  ) {
    return {
      ...invoice,
      payUrl: this.messaging.payUrl(invoice.payToken),
      // 입금자명이 원생·학부모 이름과 다르면 강사가 통장에서 한 번 더 확인하도록 표시
      depositorMismatch:
        invoice.status === InvoiceStatus.REPORTED &&
        !depositorMatches(invoice.depositorName, [invoice.student.name, invoice.student.parentName]),
    };
  }

  /** 이번 달 청구서 초안(아직 청구하지 않은 재원생). 일할 계산·형제 할인·직접 입력 금액을 반영한다 */
  private async buildDrafts(academyId: string, month: string, overrides: Map<string, number>) {
    const academy = await this.prisma.academy.findUniqueOrThrow({
      where: { id: academyId },
      select: { siblingDiscountType: true, siblingDiscountValue: true },
    });
    const students = await this.prisma.rosterStudent.findMany({
      where: { academyId, status: RosterStudentStatus.ACTIVE },
      select: {
        id: true,
        name: true,
        parentPhone: true,
        createdAt: true,
        startDate: true,
        monthlyFee: true,
        class: { select: { monthlyFee: true } },
        invoices: { where: { billingMonth: month, chargeKey: TUITION }, select: { id: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    const notBilled = students.filter((student) => student.invoices.length === 0);
    const result = draftInvoices(
      notBilled.map((student) => ({
        id: student.id,
        name: student.name,
        parentPhone: student.parentPhone,
        createdAt: student.createdAt,
        startDate: student.startDate,
        fee: student.monthlyFee ?? student.class?.monthlyFee ?? null,
      })),
      month,
      { type: academy.siblingDiscountType, value: academy.siblingDiscountValue },
      overrides,
      students,
    );
    return { ...result, alreadyExists: students.length - notBilled.length };
  }

  async previewInvoices(userId: string, academyId: string, month: string) {
    await this.assertAcademy(userId, academyId);
    const { drafts, skippedNoFee, notStarted } = await this.buildDrafts(academyId, month, new Map());
    return {
      month,
      drafts,
      total: drafts.reduce((sum, draft) => sum + draft.amount, 0),
      skippedNoFee,
      notStarted,
    };
  }

  async generateInvoices(userId: string, academyId: string, dto: GenerateInvoicesDto) {
    await this.assertAcademy(userId, academyId);
    const dueDate = parseDueDate(dto.dueDate);
    const overrides = new Map((dto.overrides ?? []).map((item) => [item.studentId, item.amount] as [string, number]));
    const { drafts, skippedNoFee, notStarted, alreadyExists } = await this.buildDrafts(academyId, dto.month, overrides);

    const rows: Prisma.InvoiceCreateManyInput[] = drafts
      .filter((draft) => draft.amount > 0)
      .map((draft) => ({
        academyId,
        studentId: draft.studentId,
        billingMonth: dto.month,
        amount: draft.amount,
        baseAmount: draft.baseAmount,
        discountAmount: draft.discountAmount,
        adjustmentNote: draft.notes.length ? draft.notes.join(' · ') : null,
        dueDate,
        payToken: newPayToken(),
      }));
    const zeroAmount = drafts.filter((draft) => draft.amount <= 0).map((draft) => draft.name);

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

    return { created: created.count, alreadyExists, skippedNoFee, notStarted, zeroAmount, send: sendResult };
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
          title: invoice.title,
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
        message: { to: phone, ...this.messaging.compose(content) },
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

    const now = new Date();
    // 실패한 청구서에는 이유를 남기고, 성공하면 지운다(화면의 ‘발송 실패’ 표시와 다시 보내기)
    for (const item of failed) {
      await this.prisma.invoice.update({
        where: { id: item.invoiceId },
        data: { lastSendFailedAt: now, lastSendError: friendlySendError(item.error) },
      });
    }
    if (sentIds.length) {
      await this.prisma.invoice.updateMany({
        where: { id: { in: sentIds } },
        data: { lastSendFailedAt: null, lastSendError: null },
      });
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

    if (dto.amount !== undefined && dto.amount !== invoice.amount) {
      if (invoice.status !== InvoiceStatus.UNPAID) {
        throw new BadRequestException('미납 상태인 청구만 금액을 바꿀 수 있습니다.');
      }
      if (dto.amount <= 0) throw new BadRequestException('금액은 0원보다 커야 합니다.');
      data.amount = dto.amount;
      data.baseAmount = invoice.baseAmount ?? invoice.amount;
      data.discountAmount = 0;
      data.adjustmentNote = dto.note?.trim() || '이번 달 금액 조정';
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
    } else if (dto.status === InvoiceStatus.REPORTED) {
      // ‘입금 확인’ 되돌리기: 학부모가 알린 입금 기록(reportedAt·입금자명)은 그대로 두고 완납만 푼다
      if (!invoice.reportedAt) throw new BadRequestException('학부모가 입금을 알린 청구만 입금 알림으로 되돌릴 수 있습니다.');
      data.status = InvoiceStatus.REPORTED;
      data.paidAt = null;
      data.paidMethod = null;
    } else if (dto.status) {
      data.status = dto.status;
    } else if (dto.paidMethod) {
      data.paidMethod = dto.paidMethod;
    }

    return this.prisma.invoice.update({ where: { id: invoiceId }, data, include: invoiceInclude });
  }

  // ─── 공지 ────────────────────────────────────────────

  async sendBroadcast(userId: string, academyId: string, dto: SendBroadcastDto, template?: TemplateMessage) {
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

    const content = template ?? noticeMessage({ academyName: academy.name, title, content: contentText });
    const outcomes = await this.messaging.dispatch(
      academyId,
      [...recipients].map(([phone, studentId]) => ({
        kind: MessageKind.ANNOUNCEMENT,
        studentId,
        broadcastId: broadcast.id,
        message: { to: phone, ...this.messaging.compose(content) },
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
        messages: { select: { status: true, recipientPhone: true, studentId: true }, orderBy: { createdAt: 'asc' } },
      },
    });
    // 같은 수신자가 다시 보내기로 성공했으면 실패로 세지 않는다(수신자별 마지막 결과)
    return broadcasts.map(({ messages, ...broadcast }) => {
      const latest = new Map<string, string>();
      for (const message of messages) latest.set(message.studentId ?? message.recipientPhone, message.status);
      const statuses = [...latest.values()];
      return {
        ...broadcast,
        sentCount: statuses.filter((status) => status === 'SENT').length,
        failedCount: statuses.filter((status) => status === 'FAILED').length,
      };
    });
  }

  /** 공지에서 마지막 결과가 실패인 수신자(원생 이름, 이유) */
  async listBroadcastFailures(userId: string, broadcastId: string) {
    const broadcast = await this.loadOwnedBroadcast(userId, broadcastId);
    const logs = await this.prisma.messageLog.findMany({
      where: { broadcastId: broadcast.id },
      orderBy: { createdAt: 'asc' },
      select: {
        status: true,
        recipientPhone: true,
        error: true,
        studentId: true,
        student: { select: { name: true, parentPhone: true } },
      },
    });
    const latest = new Map<string, (typeof logs)[number]>();
    for (const log of logs) latest.set(log.studentId ?? log.recipientPhone, log);
    return [...latest.values()]
      .filter((log) => log.status === 'FAILED')
      .map((log) => ({
        studentId: log.studentId,
        name: log.student?.name ?? null,
        phone: log.student?.parentPhone ?? log.recipientPhone,
        // 실패한 뒤 원생 화면에서 번호를 고쳤는지
        phoneChanged: Boolean(log.student && normalizePhone(log.student.parentPhone) !== log.recipientPhone),
        reason: friendlySendError(log.error),
      }));
  }

  /** 실패한 사람에게만 같은 공지를 다시 보낸다. 원생 번호가 바뀌었으면 새 번호로 보낸다 */
  async retryBroadcast(userId: string, broadcastId: string) {
    const broadcast = await this.loadOwnedBroadcast(userId, broadcastId);
    const failures = await this.listBroadcastFailures(userId, broadcastId);
    if (failures.length === 0) return { sent: 0, failed: 0 };

    const academy = await this.prisma.academy.findUniqueOrThrow({
      where: { id: broadcast.academyId },
      select: { name: true },
    });
    // 수업 변경 공지는 수업 변경 템플릿으로 다시 보낸다
    const change = await this.prisma.classChange.findFirst({
      where: { broadcastId: broadcast.id },
      include: { class: { select: { name: true, schedules: { select: { dayOfWeek: true, startTime: true } } } } },
    });
    const content = change
      ? classChangeTemplate(academy.name, change)
      : noticeMessage({ academyName: academy.name, title: broadcast.title, content: broadcast.content });
    const recipients = new Map<string, string | null>();
    for (const failure of failures) {
      const phone = normalizePhone(failure.phone);
      if (phone && !recipients.has(phone)) recipients.set(phone, failure.studentId);
    }
    const outcomes = await this.messaging.dispatch(
      broadcast.academyId,
      [...recipients].map(([phone, studentId]) => ({
        kind: MessageKind.ANNOUNCEMENT,
        studentId: studentId ?? undefined,
        broadcastId: broadcast.id,
        message: { to: phone, ...this.messaging.compose(content) },
      })),
    );
    const sent = outcomes.filter((outcome) => outcome.ok).length;
    if (sent) {
      await this.prisma.broadcast.update({ where: { id: broadcast.id }, data: { recipientCount: { increment: sent } } });
    }
    return { sent, failed: outcomes.length - sent };
  }

  private async loadOwnedBroadcast(userId: string, broadcastId: string) {
    const broadcast = await this.prisma.broadcast.findUnique({
      where: { id: broadcastId },
      include: { academy: { select: { ownerId: true } } },
    });
    if (!broadcast) throw new NotFoundException('공지를 찾을 수 없습니다.');
    if (broadcast.academy.ownerId !== userId) throw new ForbiddenException('권한이 없습니다.');
    return broadcast;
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
        student: { select: { id: true, name: true, shuttleToken: true, _count: { select: { busRiders: true } } } },
        academy: { select: { name: true, phone: true, bankName: true, bankAccount: true, bankHolder: true } },
      },
    });
    if (!invoice || invoice.status === InvoiceStatus.CANCELLED) {
      throw new NotFoundException('결제 안내를 찾을 수 없습니다.');
    }
    // 차량을 타는 원생이면 학부모가 여기서 차량 알림 링크로 갈 수 있게(문자 비용 없이 알리는 길)
    let shuttlePath: string | null = null;
    if (invoice.student._count.busRiders > 0) {
      let token = invoice.student.shuttleToken;
      if (!token) {
        token = randomBytes(18).toString('base64url');
        await this.prisma.rosterStudent.update({ where: { id: invoice.student.id }, data: { shuttleToken: token } });
      }
      shuttlePath = `/r/${token}`;
    }
    return {
      shuttlePath,
      academy: invoice.academy,
      studentName: invoice.student.name,
      billingMonth: invoice.billingMonth,
      /** 추가 청구 항목 이름(월 수강료면 null) */
      title: invoice.title,
      amount: invoice.amount,
      baseAmount: invoice.baseAmount,
      discountAmount: invoice.discountAmount,
      adjustmentNote: invoice.adjustmentNote,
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
