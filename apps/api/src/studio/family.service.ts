import { randomBytes } from 'crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvoiceStatus } from '@prisma/client';
import { Workbook } from 'exceljs';
import { planAllows } from './plan';
import { PrismaService } from '../prisma/prisma.service';
import { AcademyAccessService } from './academy-access.service';
import {
  certificateRows,
  certificateYears,
  familyOf,
  guessInstitutionKind,
  INVOICE_STATUS_LABEL,
  kstDate,
  kstDateTime,
  PAID_METHOD_LABEL,
  safeFileName,
  STUDENT_STATUS_LABEL,
} from './family-rules';

const newToken = () => randomBytes(18).toString('base64url');
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** 학부모 페이지에 보여 줄 기간 */
const INVOICE_MONTHS = 24;
const NOTICE_DAYS = 365;
const NOTICE_LIMIT = 50;

function monthsAgo(months: number) {
  const now = new Date(Date.now() + 9 * 3600_000);
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * 학부모 페이지(/p/[familyToken]): 로그인 없이 자녀별 공지·납부 이력·교육비 납입증명서.
 * 같은 학원에서 학부모 번호가 같은 원생(형제)을 한 링크에서 함께 보여 준다.
 * 엑셀 내보내기(원생·수납)도 여기 둔다.
 */
@Injectable()
export class FamilyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AcademyAccessService,
    private readonly config: ConfigService,
  ) {}

  private webBase() {
    return (this.config.get<string>('WEB_BASE_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
  }

  async ensureFamilyToken(studentId: string) {
    const student = await this.prisma.rosterStudent.findUniqueOrThrow({ where: { id: studentId }, select: { familyToken: true } });
    if (student.familyToken) return student.familyToken;
    const token = newToken();
    await this.prisma.rosterStudent.update({ where: { id: studentId }, data: { familyToken: token } });
    return token;
  }

  familyPath(token: string) {
    return `/p/${token}`;
  }

  // ─── 학부모(로그인 없음) ───

  private async family(token: string) {
    const me = await this.prisma.rosterStudent.findUnique({
      where: { familyToken: token },
      select: { id: true, academyId: true, parentPhone: true },
    });
    if (!me) throw new NotFoundException('학부모 페이지를 찾을 수 없습니다.');
    const academy = await this.prisma.academy.findUniqueOrThrow({
      where: { id: me.academyId },
      select: {
        id: true,
        name: true,
        phone: true,
        address: true,
        bizNo: true,
        categories: true,
        plan: true,
        owner: { select: { name: true } },
      },
    });
    const all = await this.prisma.rosterStudent.findMany({
      where: { academyId: me.academyId },
      select: { id: true, parentPhone: true },
    });
    const ids = familyOf(all, me).map((student) => student.id);
    return { me, academy, ids };
  }

  async publicFamily(token: string) {
    const { me, academy, ids } = await this.family(token);
    const fromMonth = monthsAgo(INVOICE_MONTHS - 1);
    const [students, invoices, logs] = await Promise.all([
      this.prisma.rosterStudent.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true, status: true, shuttleToken: true, class: { select: { name: true } }, _count: { select: { busRiders: true } } },
        orderBy: [{ status: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.invoice.findMany({
        where: { studentId: { in: ids }, status: { not: InvoiceStatus.CANCELLED } },
        select: {
          id: true,
          studentId: true,
          billingMonth: true,
          chargeKey: true,
          title: true,
          amount: true,
          status: true,
          dueDate: true,
          paidAt: true,
          payToken: true,
          sentAt: true,
        },
        orderBy: [{ billingMonth: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.messageLog.findMany({
        where: {
          academyId: academy.id,
          studentId: { in: ids },
          broadcastId: { not: null },
          createdAt: { gte: new Date(Date.now() - NOTICE_DAYS * 86_400_000) },
        },
        select: { broadcastId: true },
        distinct: ['broadcastId'],
      }),
    ]);
    const broadcasts = await this.prisma.broadcast.findMany({
      where: { id: { in: logs.map((log) => log.broadcastId!).filter(Boolean) } },
      select: { id: true, title: true, content: true, createdAt: true, class: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: NOTICE_LIMIT,
    });
    const shuttleOn = planAllows(academy.plan, 'SHUTTLE');

    const children = [];
    for (const student of students) {
      const mine = invoices.filter((invoice) => invoice.studentId === student.id);
      // 차량을 타는 원생이면 오늘 차량 현황으로 갈 수 있게(결제 안내와 같은 규칙)
      let shuttlePath: string | null = null;
      if (shuttleOn && student._count.busRiders > 0) {
        let rideToken = student.shuttleToken;
        if (!rideToken) {
          rideToken = newToken();
          await this.prisma.rosterStudent.update({ where: { id: student.id }, data: { shuttleToken: rideToken } });
        }
        shuttlePath = `/r/${rideToken}`;
      }
      children.push({
        id: student.id,
        name: student.name,
        className: student.class?.name ?? null,
        status: student.status,
        isLinkOwner: student.id === me.id,
        shuttlePath,
        // 미납·입금 알림은 오래돼도 보이고, 완납은 최근 2년만
        invoices: mine
          .filter((invoice) => invoice.status !== InvoiceStatus.PAID || invoice.billingMonth >= fromMonth)
          .map((invoice) => ({
            id: invoice.id,
            billingMonth: invoice.billingMonth,
            title: invoice.title,
            amount: invoice.amount,
            status: invoice.status,
            dueDate: invoice.dueDate,
            paidAt: invoice.paidAt,
            // 아직 보내지 않은 청구서는 결제 안내를 열지 않는다
            payPath: invoice.sentAt || invoice.status === InvoiceStatus.PAID ? `/pay/${invoice.payToken}` : null,
          }))
          .filter((invoice) => invoice.payPath !== null || invoice.status === InvoiceStatus.PAID),
        certificateYears: certificateYears(mine),
      });
    }

    return {
      academy: { name: academy.name, phone: academy.phone },
      children,
      notices: broadcasts.map((broadcast) => ({
        id: broadcast.id,
        title: broadcast.title,
        content: broadcast.content,
        className: broadcast.class?.name ?? null,
        createdAt: broadcast.createdAt,
      })),
    };
  }

  async publicCertificate(token: string, studentId: string, year: number) {
    const { academy, ids } = await this.family(token);
    if (!ids.includes(studentId)) throw new NotFoundException('이 링크에서 볼 수 없는 원생입니다.');
    return this.certificate(academy, studentId, year);
  }

  // ─── 강사 화면 ───

  async studioFamilyLink(userId: string, academyId: string, studentId: string) {
    await this.access.assert(userId, academyId, 'MANAGER');
    await this.studentOf(academyId, studentId);
    const token = await this.ensureFamilyToken(studentId);
    return { url: `${this.webBase()}${this.familyPath(token)}` };
  }

  async studioCertificate(userId: string, academyId: string, studentId: string, year: number) {
    await this.access.assert(userId, academyId, 'MANAGER');
    await this.studentOf(academyId, studentId);
    const academy = await this.prisma.academy.findUniqueOrThrow({
      where: { id: academyId },
      select: { id: true, name: true, phone: true, address: true, bizNo: true, categories: true, owner: { select: { name: true } } },
    });
    return this.certificate(academy, studentId, year);
  }

  private async studentOf(academyId: string, studentId: string) {
    const student = await this.prisma.rosterStudent.findFirst({ where: { id: studentId, academyId }, select: { id: true } });
    if (!student) throw new NotFoundException('원생을 찾을 수 없습니다.');
    return student;
  }

  private async certificate(
    academy: { name: string; phone: string | null; address: string; bizNo: string | null; categories: string[]; owner: { name: string | null } },
    studentId: string,
    year: number,
  ) {
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new BadRequestException('연도를 확인해 주세요.');
    const student = await this.prisma.rosterStudent.findUniqueOrThrow({
      where: { id: studentId },
      select: { name: true, parentName: true },
    });
    const invoices = await this.prisma.invoice.findMany({
      where: { studentId, status: InvoiceStatus.PAID, paidAt: { not: null } },
      select: { billingMonth: true, chargeKey: true, amount: true, status: true, paidAt: true },
    });
    const { rows, total } = certificateRows(invoices, year);
    return {
      year,
      institution: {
        name: academy.name,
        bizNo: academy.bizNo,
        address: academy.address,
        phone: academy.phone,
        representative: academy.owner.name,
        kind: guessInstitutionKind(academy.categories),
      },
      studentName: student.name,
      parentName: student.parentName,
      rows,
      total,
      availableYears: certificateYears(invoices),
      issuedAt: kstDate(new Date()),
    };
  }

  // ─── 엑셀 내보내기(학원 관리자·관리자) ───

  async exportStudents(userId: string, academyId: string) {
    await this.access.assert(userId, academyId, 'MANAGER');
    const academy = await this.prisma.academy.findUniqueOrThrow({ where: { id: academyId }, select: { name: true } });
    const students = await this.prisma.rosterStudent.findMany({
      where: { academyId },
      include: { class: { select: { name: true } } },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });
    const book = new Workbook();
    book.creator = '에듀픽';
    const sheet = book.addWorksheet('원생');
    sheet.columns = [
      { header: '이름', key: 'name', width: 12 },
      { header: '반', key: 'className', width: 16 },
      { header: '상태', key: 'status', width: 8 },
      { header: '학부모 이름', key: 'parentName', width: 12 },
      { header: '학부모 연락처', key: 'parentPhone', width: 16 },
      { header: '월 수강료(원)', key: 'monthlyFee', width: 14 },
      { header: '수업 시작일', key: 'startDate', width: 12 },
      { header: '납부일(원생별)', key: 'payDay', width: 14 },
      { header: '메모', key: 'memo', width: 30 },
      { header: '등록일', key: 'createdAt', width: 12 },
    ];
    for (const student of students) {
      sheet.addRow({
        name: student.name,
        className: student.class?.name ?? '',
        status: STUDENT_STATUS_LABEL[student.status] ?? student.status,
        parentName: student.parentName ?? '',
        parentPhone: student.parentPhone,
        monthlyFee: student.monthlyFee ?? null,
        startDate: kstDate(student.startDate),
        payDay: student.payDay ? `${student.payDay}일` : '',
        memo: student.memo ?? '',
        createdAt: kstDate(student.createdAt),
      });
    }
    this.styleSheet(sheet, ['monthlyFee']);
    return {
      fileName: `${safeFileName(academy.name)}_원생_${kstDate(new Date())}.xlsx`,
      buffer: Buffer.from(await book.xlsx.writeBuffer()),
    };
  }

  async exportInvoices(userId: string, academyId: string, from: string, to: string) {
    await this.access.assert(userId, academyId, 'MANAGER');
    if (!MONTH.test(from) || !MONTH.test(to)) throw new BadRequestException('기간은 YYYY-MM 형식이어야 합니다.');
    if (from > to) throw new BadRequestException('시작 달이 끝 달보다 늦어요.');
    const academy = await this.prisma.academy.findUniqueOrThrow({ where: { id: academyId }, select: { name: true } });
    const invoices = await this.prisma.invoice.findMany({
      where: { academyId, billingMonth: { gte: from, lte: to } },
      include: { student: { select: { name: true, parentPhone: true, class: { select: { name: true } } } } },
      orderBy: [{ billingMonth: 'asc' }, { createdAt: 'asc' }],
    });

    const book = new Workbook();
    book.creator = '에듀픽';
    const sheet = book.addWorksheet('수납 내역');
    sheet.columns = [
      { header: '청구 월', key: 'billingMonth', width: 10 },
      { header: '원생', key: 'student', width: 12 },
      { header: '반', key: 'className', width: 16 },
      { header: '항목', key: 'item', width: 16 },
      { header: '금액(원)', key: 'amount', width: 12 },
      { header: '정가(원)', key: 'baseAmount', width: 12 },
      { header: '형제 할인(원)', key: 'discount', width: 12 },
      { header: '조정 설명', key: 'note', width: 22 },
      { header: '상태', key: 'status', width: 10 },
      { header: '납부일', key: 'dueDate', width: 12 },
      { header: '안내 보낸 때', key: 'sentAt', width: 17 },
      { header: '입금 알림 때', key: 'reportedAt', width: 17 },
      { header: '입금자명', key: 'depositor', width: 12 },
      { header: '입금 확인 때', key: 'paidAt', width: 17 },
      { header: '확인 방법', key: 'method', width: 10 },
      { header: '다시 안내(회)', key: 'reminds', width: 12 },
      { header: '학부모 연락처', key: 'parentPhone', width: 16 },
    ];
    for (const invoice of invoices) {
      sheet.addRow({
        billingMonth: invoice.billingMonth,
        student: invoice.student.name,
        className: invoice.student.class?.name ?? '',
        item: invoice.title ?? '월 수강료',
        amount: invoice.amount,
        baseAmount: invoice.baseAmount ?? null,
        discount: invoice.discountAmount || null,
        note: invoice.adjustmentNote ?? '',
        status: INVOICE_STATUS_LABEL[invoice.status] ?? invoice.status,
        dueDate: kstDate(invoice.dueDate),
        sentAt: kstDateTime(invoice.sentAt),
        reportedAt: kstDateTime(invoice.reportedAt),
        depositor: invoice.depositorName ?? '',
        paidAt: kstDateTime(invoice.paidAt),
        method: invoice.paidMethod ? (PAID_METHOD_LABEL[invoice.paidMethod] ?? invoice.paidMethod) : '',
        reminds: invoice.remindCount || null,
        parentPhone: invoice.student.parentPhone,
      });
    }
    this.styleSheet(sheet, ['amount', 'baseAmount', 'discount']);

    // 달별 요약(취소 제외)
    const summary = book.addWorksheet('달별 요약');
    summary.columns = [
      { header: '청구 월', key: 'month', width: 10 },
      { header: '청구 건수', key: 'count', width: 10 },
      { header: '청구 금액(원)', key: 'billed', width: 14 },
      { header: '완납 금액(원)', key: 'paid', width: 14 },
      { header: '미납·입금 알림 금액(원)', key: 'open', width: 22 },
    ];
    const months = new Map<string, { count: number; billed: number; paid: number; open: number }>();
    for (const invoice of invoices) {
      if (invoice.status === InvoiceStatus.CANCELLED) continue;
      const row = months.get(invoice.billingMonth) ?? { count: 0, billed: 0, paid: 0, open: 0 };
      row.count += 1;
      row.billed += invoice.amount;
      if (invoice.status === InvoiceStatus.PAID) row.paid += invoice.amount;
      else row.open += invoice.amount;
      months.set(invoice.billingMonth, row);
    }
    for (const [month, row] of [...months].sort(([a], [b]) => a.localeCompare(b))) summary.addRow({ month, ...row });
    this.styleSheet(summary, ['billed', 'paid', 'open']);

    const range = from === to ? from : `${from}~${to}`;
    return {
      fileName: `${safeFileName(academy.name)}_수납_${range}.xlsx`,
      buffer: Buffer.from(await book.xlsx.writeBuffer()),
    };
  }

  private styleSheet(sheet: import('exceljs').Worksheet, moneyKeys: string[]) {
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F4F6' } };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    for (const key of moneyKeys) sheet.getColumn(key).numFmt = '#,##0';
    if (sheet.rowCount > 1) sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columnCount } };
  }
}
