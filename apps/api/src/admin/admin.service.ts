import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StudioService } from '../studio/studio.service';
import { median, summarizeInvoices } from './pilot-metrics';
import { decideIncludeTest, isTestAcademy } from './admin-console.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function shiftMonth(month: string, diff: number) {
  const [year, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, m - 1 + diff, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** 한국 시간 기준 그 달의 시작·끝 */
function monthRange(month: string) {
  return {
    start: new Date(`${month}-01T00:00:00+09:00`),
    end: new Date(`${shiftMonth(month, 1)}-01T00:00:00+09:00`),
  };
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly studio: StudioService,
  ) {}

  runAutoReminders() {
    return this.studio.runAutoReminders();
  }

  runAutoInvoices() {
    return this.studio.runAutoInvoices();
  }

  async pilotMetrics(month: string, picked?: boolean) {
    if (!MONTH_PATTERN.test(month)) throw new BadRequestException('month는 YYYY-MM 형식이어야 합니다.');
    const prevMonth = shiftMonth(month, -1);
    const { start, end } = monthRange(month);
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * DAY_MS);

    const everyAcademy = await this.prisma.academy.findMany({ select: { isDemo: true, owner: { select: { email: true } } } });
    const includeTest = decideIncludeTest(picked, everyAcademy.filter((academy) => !isTestAcademy(academy)).length);
    const academies = (
      await this.prisma.academy.findMany({
        where: { rosterStudents: { some: {} } },
        select: {
          id: true,
          name: true,
          createdAt: true,
          autoRemindEnabled: true,
          isDemo: true,
          owner: { select: { email: true, name: true } },
          _count: { select: { rosterStudents: { where: { status: 'ACTIVE' } } } },
        },
        orderBy: { createdAt: 'asc' },
      })
    ).filter((academy) => includeTest || !isTestAcademy(academy));
    const ids = academies.map((academy) => academy.id);

    const [invoices, prevSent, broadcasts, lastMessages, recentPaid] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { academyId: { in: ids }, billingMonth: month, chargeKey: 'TUITION' },
        select: {
          academyId: true,
          status: true,
          sentAt: true,
          reportedAt: true,
          paidAt: true,
          remindCount: true,
          autoRemindCount: true,
        },
      }),
      this.prisma.invoice.findMany({
        where: { academyId: { in: ids }, billingMonth: prevMonth, chargeKey: 'TUITION', sentAt: { not: null } },
        select: { academyId: true },
        distinct: ['academyId'],
      }),
      this.prisma.broadcast.groupBy({
        by: ['academyId'],
        where: { academyId: { in: ids }, createdAt: { gte: start, lt: end } },
        _count: { _all: true },
      }),
      this.prisma.messageLog.groupBy({
        by: ['academyId'],
        where: { academyId: { in: ids }, kind: { not: 'PLATFORM' } },
        _max: { createdAt: true },
      }),
      this.prisma.invoice.findMany({
        where: { academyId: { in: ids }, paidAt: { gte: weekAgo } },
        select: { academyId: true, paidAt: true },
      }),
    ]);

    const prevSentSet = new Set(prevSent.map((row) => row.academyId));
    const broadcastCount = new Map(broadcasts.map((row) => [row.academyId, row._count._all]));
    // 마지막 활동: 문자 발송 또는 입금 확인 중 가장 최근
    const lastActive = new Map<string, Date>();
    for (const row of lastMessages) if (row._max.createdAt) lastActive.set(row.academyId, row._max.createdAt);
    for (const row of recentPaid) {
      const current = lastActive.get(row.academyId);
      if (row.paidAt && (!current || row.paidAt > current)) lastActive.set(row.academyId, row.paidAt);
    }

    const rows = academies.map((academy) => {
      const { daysToPaid: _daysToPaid, ...summary } = summarizeInvoices(
        invoices.filter((invoice) => invoice.academyId === academy.id),
      );
      const last = lastActive.get(academy.id) ?? null;
      return {
        academyId: academy.id,
        academyName: academy.name,
        ownerName: academy.owner.name,
        ownerEmail: academy.owner.email,
        joinedAt: academy.createdAt,
        activeStudents: academy._count.rosterStudents,
        autoRemindEnabled: academy.autoRemindEnabled,
        broadcasts: broadcastCount.get(academy.id) ?? 0,
        lastActiveAt: last,
        activeLast7Days: Boolean(last && last >= weekAgo),
        sentThisMonth: summary.sentCount > 0,
        sentLastMonth: prevSentSet.has(academy.id),
        ...summary,
      };
    });

    const overall = summarizeInvoices(invoices);
    return {
      month,
      prevMonth,
      includeTest,
      generatedAt: now,
      totals: {
        teachers: rows.length,
        sentThisMonth: rows.filter((row) => row.sentThisMonth).length,
        consecutive: rows.filter((row) => row.sentThisMonth && row.sentLastMonth).length,
        activeLast7Days: rows.filter((row) => row.activeLast7Days).length,
        autoRemindOn: rows.filter((row) => row.autoRemindEnabled).length,
        invoiceCount: overall.invoiceCount,
        sentCount: overall.sentCount,
        paidCount: overall.paidCount,
        settledCount: overall.settledCount,
        linkRate: overall.linkRate,
        paidRate: overall.paidRate,
        medianDaysToPaid: median(overall.daysToPaid),
        manualReminders: overall.manualReminders,
        autoReminders: overall.autoReminders,
      },
      rows,
    };
  }
}
