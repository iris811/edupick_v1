import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AcademyPlan, AcademyStatus, InvoiceStatus, MessageStatus, Prisma, RosterStudentStatus, SupportRequestStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { friendlySendError, normalizePhone } from '../messaging/messaging.types';
import { AdminAcademyUpdateDto, AdminRequestUpdateDto, AdminStudentUpdateDto } from './dto/admin.dto';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 테스트로 만든 학원: 체험(데모) 학원이거나 원장 이메일이 .local·.test(자동 테스트) */
/** 자동 테스트·체험용 계정 이메일(.local·.test). 카카오로 가입해 이메일이 없는 원장은 실제 사용자다 */
export const isTestEmail = (email: string | null | undefined) => Boolean(email && /\.(local|test)$/i.test(email));

export const isTestAcademy = (academy: { isDemo: boolean; owner: { email: string | null } | null }) =>
  academy.isDemo || isTestEmail(academy.owner?.email);

/**
 * 테스트·체험 학원을 셀지. 운영자가 고르지 않았으면(undefined) 실제 학원이 한 곳도 없을 때만 함께 센다.
 * 실제 학원이 생기면 자동으로 빠진다.
 */
export function decideIncludeTest(picked: boolean | undefined, realCount: number) {
  return picked ?? realCount === 0;
}

/** 쿼리 문자열 'true'/'false'를 고른 값으로, 없으면 undefined(자동) */
export const parsePicked = (value?: string) => (value === 'true' ? true : value === 'false' ? false : undefined);

function kstMonth(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 3600_000);
  return `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** 바뀐 필드만 before/after로 남긴다 */
function diff<T extends Record<string, unknown>>(before: T, patch: Partial<T>) {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const old = before[key] instanceof Date ? (before[key] as Date).toISOString() : before[key];
    const next = value instanceof Date ? value.toISOString() : value;
    if (old !== next) {
      b[key] = old ?? null;
      a[key] = next ?? null;
    }
  }
  return { before: b, after: a, changed: Object.keys(a).length > 0 };
}

/**
 * 운영자(어드민) 화면. 모든 수정은 이유를 받고 AdminAuditLog에 남긴다(바뀐 값 전·후).
 * 학원 상세를 연 것도 남긴다(개인정보 열람 기록).
 */
@Injectable()
export class AdminConsoleService {
  constructor(private readonly prisma: PrismaService) {}

  private audit(entry: {
    adminEmail: string;
    action: string;
    academyId?: string | null;
    targetType?: string;
    targetId?: string;
    reason?: string | null;
    before?: Prisma.InputJsonValue;
    after?: Prisma.InputJsonValue;
  }) {
    return this.prisma.adminAuditLog.create({ data: { ...entry, academyId: entry.academyId ?? null } });
  }

  // ─── 현황 ───

  async overview(picked?: boolean) {
    const now = Date.now();
    const since7 = new Date(now - 7 * DAY_MS);
    const since1 = new Date(now - DAY_MS);
    const month = kstMonth();
    const academies = await this.prisma.academy.findMany({ select: { id: true, isDemo: true, createdAt: true, verifiedAt: true, owner: { select: { email: true } } } });
    const realOnly = academies.filter((academy) => !isTestAcademy(academy));
    const includeTest = decideIncludeTest(picked, realOnly.length);
    const real = includeTest ? academies : realOnly;
    const realIds = real.map((academy) => academy.id);
    const [students, invoices, messages, activeRows, openRequests, errors24h, openErrors, recentErrors, recentFailed, recentRequests] = await Promise.all([
      this.prisma.rosterStudent.count({ where: { academyId: { in: realIds }, status: RosterStudentStatus.ACTIVE } }),
      this.prisma.invoice.groupBy({ by: ['status'], where: { academyId: { in: realIds }, billingMonth: month }, _count: true, _sum: { amount: true } }),
      this.prisma.messageLog.groupBy({ by: ['status'], where: { academyId: { in: realIds }, createdAt: { gte: since7 } }, _count: true }),
      this.prisma.messageLog.groupBy({ by: ['academyId'], where: { academyId: { in: realIds }, kind: { not: 'PLATFORM' }, createdAt: { gte: since7 } } }),
      this.prisma.supportRequest.count({ where: { status: { not: SupportRequestStatus.DONE } } }),
      this.prisma.errorEvent.count({ where: { lastSeenAt: { gte: since1 } } }),
      this.prisma.errorEvent.count({ where: { resolvedAt: null } }),
      this.prisma.errorEvent.findMany({ where: { resolvedAt: null }, orderBy: { lastSeenAt: 'desc' }, take: 5 }),
      this.prisma.messageLog.findMany({
        where: { status: MessageStatus.FAILED, createdAt: { gte: since7 } },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, kind: true, error: true, createdAt: true, academy: { select: { id: true, name: true } } },
      }),
      this.prisma.supportRequest.findMany({
        where: { status: { not: SupportRequestStatus.DONE } },
        orderBy: { createdAt: 'asc' },
        take: 5,
        select: { id: true, category: true, content: true, status: true, createdAt: true, academy: { select: { id: true, name: true } } },
      }),
    ]);
    const invoiceBy = (status: InvoiceStatus) => invoices.find((row) => row.status === status);
    // 운영팀 확인 전의 새 학원(테스트·체험 제외): 오래된 순
    const unverifiedIds = realOnly.filter((academy) => !academy.verifiedAt).map((academy) => academy.id);
    const newAcademies = unverifiedIds.length
      ? await this.prisma.academy.findMany({
          where: { id: { in: unverifiedIds } },
          orderBy: { createdAt: 'asc' },
          take: 20,
          select: {
            id: true,
            name: true,
            ownerTitle: true,
            bizNo: true,
            bizStatus: true,
            createdAt: true,
            owner: { select: { name: true, email: true } },
            _count: { select: { rosterStudents: true, messageLogs: true } },
          },
        })
      : [];
    const sent = messages.find((row) => row.status === MessageStatus.SENT)?._count ?? 0;
    const failed = messages.find((row) => row.status === MessageStatus.FAILED)?._count ?? 0;
    return {
      month,
      includeTest,
      academies: {
        total: real.length,
        /** 실제 학원 수(테스트·체험 제외). 화면이 기본값을 정할 때 쓴다 */
        real: realOnly.length,
        test: academies.length - realOnly.length,
        new7d: real.filter((academy) => academy.createdAt >= since7).length,
        active7d: activeRows.length,
      },
      students,
      invoices: {
        count: invoices.filter((row) => row.status !== InvoiceStatus.CANCELLED).reduce((sum, row) => sum + row._count, 0),
        paid: invoiceBy(InvoiceStatus.PAID)?._count ?? 0,
        paidAmount: invoiceBy(InvoiceStatus.PAID)?._sum.amount ?? 0,
        unpaidAmount: (invoiceBy(InvoiceStatus.UNPAID)?._sum.amount ?? 0) + (invoiceBy(InvoiceStatus.REPORTED)?._sum.amount ?? 0),
      },
      messages7d: { sent, failed, failRate: sent + failed ? failed / (sent + failed) : null },
      requests: { open: openRequests, recent: recentRequests },
      errors: { last24h: errors24h, open: openErrors, recent: recentErrors.map(({ stack: _stack, ...rest }) => rest) },
      recentFailed: recentFailed.map((row) => ({ ...row, friendly: friendlySendError(row.error) })),
      newAcademies: newAcademies.map(({ _count, owner, ...academy }) => ({
        ...academy,
        ownerName: owner?.name ?? null,
        ownerEmail: owner?.email ?? null,
        students: _count.rosterStudents,
        messages: _count.messageLogs,
      })),
    };
  }

  // ─── 학원 ───

  async academies(q?: string, picked?: boolean) {
    const term = q?.trim();
    const digits = term?.replace(/\D/g, '');
    const where: Prisma.AcademyWhereInput = term
      ? {
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { owner: { email: { contains: term, mode: 'insensitive' } } },
            { owner: { name: { contains: term, mode: 'insensitive' } } },
            ...(digits && digits.length >= 4 ? [{ phone: { contains: digits } }, { owner: { phone: { contains: digits } } }] : []),
            // 원생·학부모 번호로도 찾는다(학부모가 학원 이름을 모를 때)
            { rosterStudents: { some: { OR: [{ name: { contains: term } }, ...(digits && digits.length >= 4 ? [{ parentPhone: { contains: digits } }] : [])] } } },
          ],
        }
      : {};
    const rows = await this.prisma.academy.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        name: true,
        status: true,
        isDemo: true,
        plan: true,
        categories: true,
        createdAt: true,
        verifiedAt: true,
        owner: { select: { name: true, email: true } },
        _count: { select: { members: true, rosterStudents: { where: { status: RosterStudentStatus.ACTIVE } }, supportRequests: { where: { status: { not: SupportRequestStatus.DONE } } } } },
      },
    });
    const includeTest = decideIncludeTest(picked, await this.realAcademyCount());
    const list = rows.filter((academy) => includeTest || !isTestAcademy(academy));
    const ids = list.map((academy) => academy.id);
    const since7 = new Date(Date.now() - 7 * DAY_MS);
    const [lastMessage, lastInvoice, failed7] = await Promise.all([
      this.prisma.messageLog.groupBy({ by: ['academyId'], where: { academyId: { in: ids }, kind: { not: 'PLATFORM' } }, _max: { createdAt: true } }),
      this.prisma.invoice.groupBy({ by: ['academyId'], where: { academyId: { in: ids } }, _max: { updatedAt: true } }),
      this.prisma.messageLog.groupBy({ by: ['academyId'], where: { academyId: { in: ids }, status: MessageStatus.FAILED, createdAt: { gte: since7 } }, _count: true }),
    ]);
    const latest = new Map<string, Date>();
    for (const row of lastMessage) if (row._max.createdAt) latest.set(row.academyId, row._max.createdAt);
    for (const row of lastInvoice) {
      const current = latest.get(row.academyId);
      if (row._max.updatedAt && (!current || row._max.updatedAt > current)) latest.set(row.academyId, row._max.updatedAt);
    }
    return list.map((academy) => ({
      id: academy.id,
      name: academy.name,
      status: academy.status,
      plan: academy.plan,
      categories: academy.categories,
      isTest: isTestAcademy(academy),
      verified: Boolean(academy.verifiedAt),
      ownerName: academy.owner?.name ?? null,
      ownerEmail: academy.owner?.email ?? null,
      createdAt: academy.createdAt,
      members: academy._count.members,
      activeStudents: academy._count.rosterStudents,
      openRequests: academy._count.supportRequests,
      failed7d: failed7.find((row) => row.academyId === academy.id)?._count ?? 0,
      lastActiveAt: latest.get(academy.id) ?? null,
    }));
  }

  async academy(adminEmail: string, academyId: string, month?: string) {
    const billingMonth = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : kstMonth();
    const academy = await this.prisma.academy.findUnique({
      where: { id: academyId },
      select: {
        id: true,
        name: true,
        address: true,
        phone: true,
        categories: true,
        status: true,
        isDemo: true,
        bankName: true,
        bankAccount: true,
        bankHolder: true,
        payDayMode: true,
        autoRemindEnabled: true,
        joinEnabled: true,
        plan: true,
        createdAt: true,
        verifiedAt: true,
        verifiedBy: true,
        bizNo: true,
        bizStatus: true,
        bizCheckedAt: true,
        ownerTitle: true,
        onboardingStep: true,
        owner: { select: { id: true, name: true, email: true, phone: true, createdAt: true } },
        members: { select: { role: true, title: true, createdAt: true, user: { select: { id: true, name: true, email: true, phone: true } } }, orderBy: { createdAt: 'asc' } },
        classes: { select: { id: true, name: true }, orderBy: { name: 'asc' } },
      },
    });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없어요.');
    const [students, invoices, messages, requests, audit, vehicles, routes, waitlist] = await Promise.all([
      this.prisma.rosterStudent.findMany({
        where: { academyId },
        orderBy: [{ status: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          parentName: true,
          parentPhone: true,
          monthlyFee: true,
          status: true,
          startDate: true,
          payDay: true,
          memo: true,
          classId: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.invoice.findMany({
        where: { academyId, billingMonth },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          studentId: true,
          title: true,
          amount: true,
          status: true,
          dueDate: true,
          sentAt: true,
          remindCount: true,
          reportedAt: true,
          depositorName: true,
          paidAt: true,
          paidMethod: true,
          lastSendError: true,
          student: { select: { name: true } },
        },
      }),
      this.prisma.messageLog.findMany({
        where: { academyId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: { id: true, kind: true, channel: true, status: true, recipientPhone: true, text: true, error: true, createdAt: true, student: { select: { name: true } } },
      }),
      this.prisma.supportRequest.findMany({
        where: { academyId },
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: { id: true, category: true, content: true, status: true, reply: true, createdAt: true, user: { select: { name: true } } },
      }),
      this.prisma.adminAuditLog.findMany({ where: { academyId, NOT: { action: 'academy.view' } }, orderBy: { createdAt: 'desc' }, take: 30 }),
      this.prisma.vehicle.count({ where: { academyId } }),
      this.prisma.busRoute.count({ where: { academyId } }),
      this.prisma.waitlistEntry.count({ where: { academyId, status: 'WAITING' } }),
    ]);
    await this.audit({ adminEmail, action: 'academy.view', academyId, targetType: 'academy', targetId: academyId });
    const className = new Map(academy.classes.map((item) => [item.id, item.name]));
    return {
      academy,
      billingMonth,
      students: students.map(({ classId, ...student }) => ({
        ...student,
        className: classId ? (className.get(classId) ?? null) : null,
      })),
      invoices: invoices.map(({ student, ...invoice }) => ({ ...invoice, studentName: student.name })),
      messages: messages.map(({ student, ...message }) => ({
        ...message,
        studentName: student?.name ?? null,
        friendlyError: message.status === MessageStatus.FAILED ? friendlySendError(message.error) : null,
      })),
      requests: requests.map(({ user, ...request }) => ({ ...request, userName: user.name })),
      audit,
      counts: { vehicles, routes, waitlist },
    };
  }

  async updateAcademy(adminEmail: string, academyId: string, dto: AdminAcademyUpdateDto) {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId } });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없어요.');
    const patch = {
      name: dto.name?.trim(),
      phone: dto.phone === undefined ? undefined : dto.phone.trim() || null,
      address: dto.address?.trim(),
      bankName: dto.bankName === undefined ? undefined : dto.bankName.trim() || null,
      bankAccount: dto.bankAccount === undefined ? undefined : dto.bankAccount.trim() || null,
      bankHolder: dto.bankHolder === undefined ? undefined : dto.bankHolder.trim() || null,
      status: dto.status as AcademyStatus | undefined,
      isDemo: dto.isDemo,
      plan: dto.plan as AcademyPlan | undefined,
    };
    const { before, after, changed } = diff(academy as unknown as Record<string, unknown>, patch);
    if (!changed) throw new BadRequestException('바뀐 내용이 없어요.');
    await this.prisma.academy.update({ where: { id: academyId }, data: after });
    await this.audit({ adminEmail, action: 'academy.update', academyId, targetType: 'academy', targetId: academyId, reason: dto.reason.trim(), before: before as Prisma.InputJsonValue, after: after as Prisma.InputJsonValue });
    if (dto.requestId) await this.linkRequest(adminEmail, dto.requestId, academyId);
    return { ok: true, changed: Object.keys(after) };
  }

  async updateStudent(adminEmail: string, studentId: string, dto: AdminStudentUpdateDto) {
    const student = await this.prisma.rosterStudent.findUnique({ where: { id: studentId } });
    if (!student) throw new NotFoundException('원생을 찾을 수 없어요.');
    let parentPhone: string | undefined;
    if (dto.parentPhone !== undefined) {
      const normalized = normalizePhone(dto.parentPhone);
      if (!normalized) throw new BadRequestException('학부모 휴대폰 번호를 확인해 주세요.');
      parentPhone = normalized;
    }
    const patch = {
      name: dto.name?.trim(),
      parentPhone,
      monthlyFee: dto.monthlyFee === undefined ? undefined : dto.monthlyFee,
      status: dto.status as RosterStudentStatus | undefined,
      startDate: dto.startDate === undefined ? undefined : new Date(`${dto.startDate}T00:00:00+09:00`),
    };
    const { before, after, changed } = diff(student as unknown as Record<string, unknown>, patch);
    if (!changed) throw new BadRequestException('바뀐 내용이 없어요.');
    await this.prisma.rosterStudent.update({
      where: { id: studentId },
      data: after,
    });
    await this.audit({
      adminEmail,
      action: 'student.update',
      academyId: student.academyId,
      targetType: 'student',
      targetId: studentId,
      reason: dto.reason.trim(),
      before: { name: student.name, ...before } as Prisma.InputJsonValue,
      after: after as Prisma.InputJsonValue,
    });
    if (dto.requestId) await this.linkRequest(adminEmail, dto.requestId, student.academyId);
    return { ok: true, changed: Object.keys(after) };
  }

  /** 새 학원 확인(하루 발송 상한을 푼다) / 확인 취소 */
  async verifyAcademy(adminEmail: string, academyId: string, verified: boolean, reason: string) {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { verifiedAt: true } });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없어요.');
    const after = verified ? { verifiedAt: new Date(), verifiedBy: adminEmail } : { verifiedAt: null, verifiedBy: null };
    await this.prisma.academy.update({ where: { id: academyId }, data: after });
    await this.audit({
      adminEmail,
      action: verified ? 'academy.verify' : 'academy.unverify',
      academyId,
      targetType: 'academy',
      targetId: academyId,
      reason: reason.trim(),
      before: { verified: Boolean(academy.verifiedAt) },
      after: { verified },
    });
    return { ok: true, verified };
  }

  /** 수정이 요청 처리라면 요청을 ‘처리 중’으로(이미 완료면 그대로) */
  private async linkRequest(adminEmail: string, requestId: string, academyId: string) {
    await this.prisma.supportRequest.updateMany({
      where: { id: requestId, academyId, status: SupportRequestStatus.OPEN },
      data: { status: SupportRequestStatus.IN_PROGRESS, handledBy: adminEmail },
    });
  }

  async realAcademyCount() {
    const academies = await this.prisma.academy.findMany({ select: { isDemo: true, owner: { select: { email: true } } } });
    return academies.filter((academy) => !isTestAcademy(academy)).length;
  }

  // ─── 요청 ───

  async requests(status?: string) {
    const where: Prisma.SupportRequestWhereInput =
      status === 'DONE' ? { status: SupportRequestStatus.DONE } : status === 'ALL' ? {} : { status: { not: SupportRequestStatus.DONE } };
    const rows = await this.prisma.supportRequest.findMany({
      where,
      orderBy: { createdAt: status === 'DONE' ? 'desc' : 'asc' },
      take: 200,
      include: { academy: { select: { id: true, name: true } }, user: { select: { name: true, email: true, phone: true } } },
    });
    return rows;
  }

  async updateRequest(adminEmail: string, requestId: string, dto: AdminRequestUpdateDto) {
    const request = await this.prisma.supportRequest.findUnique({ where: { id: requestId } });
    if (!request) throw new NotFoundException('요청을 찾을 수 없어요.');
    const now = new Date();
    const status = dto.status as SupportRequestStatus | undefined;
    const data: Prisma.SupportRequestUpdateInput = {
      handledBy: adminEmail,
      ...(dto.reply !== undefined ? { reply: dto.reply.trim() || null, repliedAt: dto.reply.trim() ? now : null } : {}),
      ...(dto.adminNote !== undefined ? { adminNote: dto.adminNote.trim() || null } : {}),
      ...(status ? { status, doneAt: status === SupportRequestStatus.DONE ? now : null } : {}),
    };
    const updated = await this.prisma.supportRequest.update({ where: { id: requestId }, data });
    await this.audit({
      adminEmail,
      action: 'request.update',
      academyId: request.academyId,
      targetType: 'request',
      targetId: requestId,
      before: { status: request.status, reply: request.reply } as Prisma.InputJsonValue,
      after: { status: updated.status, reply: updated.reply } as Prisma.InputJsonValue,
    });
    return updated;
  }

  // ─── 오류·발송 실패 ───

  async errors(status?: string) {
    return this.prisma.errorEvent.findMany({
      where: status === 'resolved' ? { resolvedAt: { not: null } } : status === 'all' ? {} : { resolvedAt: null },
      orderBy: { lastSeenAt: 'desc' },
      take: 200,
    });
  }

  async resolveError(adminEmail: string, errorId: string, resolved: boolean) {
    const event = await this.prisma.errorEvent.findUnique({ where: { id: errorId } });
    if (!event) throw new NotFoundException('오류를 찾을 수 없어요.');
    await this.prisma.errorEvent.update({ where: { id: errorId }, data: resolved ? { resolvedAt: new Date(), resolvedBy: adminEmail } : { resolvedAt: null, resolvedBy: null } });
    await this.audit({ adminEmail, action: resolved ? 'error.resolve' : 'error.reopen', academyId: event.lastAcademyId, targetType: 'error', targetId: errorId });
    return { ok: true };
  }

  /** 최근 발송 실패: 이유별로 묶고, 최근 건을 학원과 함께 */
  async failedMessages(days = 7) {
    const since = new Date(Date.now() - Math.min(Math.max(days, 1), 90) * DAY_MS);
    const rows = await this.prisma.messageLog.findMany({
      where: { status: MessageStatus.FAILED, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: 300,
      select: { id: true, kind: true, channel: true, error: true, recipientPhone: true, createdAt: true, academy: { select: { id: true, name: true } }, student: { select: { name: true } } },
    });
    const groups = new Map<string, number>();
    for (const row of rows) {
      const key = friendlySendError(row.error);
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
    return {
      days,
      total: rows.length,
      byReason: [...groups.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
      recent: rows.map(({ student, ...row }) => ({ ...row, studentName: student?.name ?? null, friendly: friendlySendError(row.error) })),
    };
  }

  // ─── 기록 ───

  async auditLog(academyId?: string, includeViews = false) {
    return this.prisma.adminAuditLog.findMany({
      where: { ...(academyId ? { academyId } : {}), ...(includeViews ? {} : { NOT: { action: 'academy.view' } }) },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
  }
}
