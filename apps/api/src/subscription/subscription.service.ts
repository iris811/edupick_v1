import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { AcademyPlan, MessageKind, PlatformInvoice, PlatformInvoiceStatus, Prisma, SubscriptionStatus } from '@prisma/client';
import { MailService } from '../mail/mail.service';
import { platformNoticeMessage, type PlatformNoticeCode } from '../messaging/message-templates';
import { MessagingService } from '../messaging/messaging.service';
import { normalizePhone } from '../messaging/messaging.types';
import { PrismaService } from '../prisma/prisma.service';
import { AcademyAccessService } from '../studio/academy-access.service';
import { PLAN_PRICES, priceFor, publicPricing } from './pricing';
import { addMonthsKst, dayText, downgradeDateFor, dueDateFor, isFinalNoticeDue, isTrialNoticeDue, kstDate, overdueStage, periodAt, periodsToBill, trialEndFor } from './subscription-rules';

/** 시스템이 한 일(미납으로 요금제 내림 등)을 운영자 작업 기록에 남길 때 쓰는 이름 */
export const SYSTEM_ACTOR = 'system:billing';

const PLAN_LABEL: Record<AcademyPlan, string> = { BASIC: '에듀픽', PLUS: '에듀픽 셔틀' };
const won = (amount: number) => `${amount.toLocaleString('ko-KR')}원`;

type Sub = Prisma.AcademySubscriptionGetPayload<object>;

export interface InvoiceAction {
  action: 'CONFIRM' | 'UNCONFIRM' | 'VOID' | 'TAX_INVOICE';
  reason: string;
  memo?: string;
}

export interface SubscriptionUpdate {
  reason: string;
  /** null이면 요금표대로, 0이면 무료 */
  customPrice?: number | null;
  /** YYYY-MM-DD(체험 중일 때만) */
  trialEndsAt?: string;
  canceled?: boolean;
}

/**
 * 학원 → 에듀픽 이용료(2026-12-03, 요금제 다음 단계 1·2).
 * - 구독은 학원마다 하나(체험 학원 제외). 처음 볼 때·매일 작업 때 없으면 만들고 30일 무료 체험을 준다.
 * - 매일 오전 9시(한국): 체험 끝 3일 전 안내, 새 청구 기간이면 청구서와 안내, 납부일 다음 날·유예 마지막 날 안내, 유예 뒤 에듀픽 셔틀 → 에듀픽.
 * - 안내는 원장 휴대폰 알림톡(안 되면 문자) + 가입 이메일(`notifyOwner`). 둘 다 없으면 운영자에게 메일.
 * - 입금은 계좌이체 → 원장이 ‘입금했어요’ → 운영자가 확인(세금계산서는 운영자가 따로 발행하고 표시).
 * 카드 자동 결제(3단계)는 PG 정기결제 계약 뒤에 붙인다.
 */
@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AcademyAccessService,
    private readonly mail: MailService,
    private readonly messaging: MessagingService,
    private readonly config: ConfigService,
  ) {}

  pricing() {
    return publicPricing();
  }

  /** 에듀픽 이용료 입금 계좌(api 환경 변수). 없으면 null → 화면은 ‘계좌 준비 중’ */
  bankAccount() {
    const name = this.config.get<string>('PLATFORM_BANK_NAME');
    const account = this.config.get<string>('PLATFORM_BANK_ACCOUNT');
    const holder = this.config.get<string>('PLATFORM_BANK_HOLDER');
    return name && account ? { name, account, holder: holder ?? null } : null;
  }

  private webBase() {
    return (this.config.get<string>('WEB_BASE_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
  }

  /** 구독이 없으면 만든다(체험 학원이면 null). 자동 테스트 계정 학원은 무료(customPrice 0) */
  async ensure(academyId: string, now = new Date()): Promise<Sub | null> {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { isDemo: true, subscription: true, owner: { select: { email: true } } } });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없어요.');
    if (academy.isDemo) return null;
    if (academy.subscription) return academy.subscription;
    // 자동 테스트 계정(.test·.local) 학원은 무료로 둔다(청구서·메일이 나가지 않게)
    const testOwner = /\.(local|test)$/i.test(academy.owner?.email ?? '');
    return this.prisma.academySubscription.upsert({
      where: { academyId },
      create: { academyId, trialEndsAt: trialEndFor(now), customPrice: testOwner ? 0 : null },
      update: {},
    });
  }

  // ─── 학원(원장) 화면 ───

  async forStudio(userId: string, academyId: string, now = new Date()) {
    await this.access.assert(userId, academyId, 'MANAGER');
    const academy = await this.prisma.academy.findUniqueOrThrow({ where: { id: academyId }, select: { plan: true, isDemo: true, owner: { select: { phone: true, email: true } } } });
    const pricing = publicPricing();
    // 이용료 안내를 받을 원장 연락처(번호·주소는 보내지 않고 있는지만)
    const contact = { phone: Boolean(normalizePhone(academy.owner?.phone)), email: Boolean(academy.owner?.email) };
    if (academy.isDemo) return { demo: true as const, plan: academy.plan, pricing, contact, subscription: null, nextCharge: null, invoices: [], bank: this.bankAccount() };
    const subscription = (await this.ensure(academyId, now))!;
    const invoices = await this.prisma.platformInvoice.findMany({
      where: { academyId },
      orderBy: { periodStart: 'desc' },
      take: 24,
      select: STUDIO_INVOICE_SELECT,
    });
    return {
      demo: false as const,
      plan: academy.plan,
      pricing,
      contact,
      subscription: { ...subscription, customPrice: undefined, hasCustomPrice: subscription.customPrice !== null },
      nextCharge: this.nextCharge(subscription, academy.plan),
      invoices: invoices.map((invoice) => ({ ...invoice, overdue: overdueStage(invoice, now) !== 'NONE', downgradeOn: kstDate(downgradeDateFor(invoice.dueDate)) })),
      bank: this.bankAccount(),
    };
  }

  /** 다음 청구일과 금액(해지했으면 null) */
  private nextCharge(subscription: Sub, plan: AcademyPlan) {
    if (subscription.status === SubscriptionStatus.CANCELED) return null;
    const date = subscription.periodEnd ?? subscription.trialEndsAt;
    return { date: kstDate(date), ...priceFor(plan, subscription.customPrice) };
  }

  /** 원장이 ‘입금했어요’ */
  async report(userId: string, invoiceId: string, depositorName: string) {
    const invoice = await this.prisma.platformInvoice.findUnique({ where: { id: invoiceId } });
    if (!invoice?.academyId) throw new NotFoundException('청구서를 찾을 수 없어요.');
    await this.access.assert(userId, invoice.academyId, 'MANAGER');
    if (invoice.status === PlatformInvoiceStatus.PAID) throw new BadRequestException('이미 입금 확인된 청구서예요.');
    if (invoice.status === PlatformInvoiceStatus.VOID) throw new BadRequestException('취소된 청구서예요.');
    const name = depositorName.trim();
    const updated = await this.prisma.platformInvoice.update({
      where: { id: invoiceId },
      data: { status: PlatformInvoiceStatus.REPORTED, reportedAt: new Date(), depositorName: name },
      select: STUDIO_INVOICE_SELECT,
    });
    void this.mail.notifyAdmins(
      `[에듀픽 이용료] ${invoice.academyName} 입금 알림 ${won(invoice.amount)}`,
      [
        `${invoice.academyName}에서 이용료를 입금했다고 알려 왔어요.`,
        '',
        `- 기간: ${kstDate(invoice.periodStart)} ~ ${kstDate(new Date(invoice.periodEnd.getTime() - 1))}`,
        `- 금액: ${won(invoice.amount)} (${PLAN_LABEL[invoice.plan]})`,
        `- 입금자명: ${name}`,
        '',
        `통장을 확인하고 입금 확인을 눌러 주세요: ${this.webBase()}/admin/billing`,
      ].join('\n'),
    );
    return updated;
  }

  // ─── 매일 작업 ───

  @Cron('0 9 * * *', { timeZone: 'Asia/Seoul' })
  async cron() {
    try {
      const result = await this.runDaily();
      if (result.created + result.overdueNotified + result.downgraded > 0) this.logger.log(`이용료 작업: ${JSON.stringify(result)}`);
    } catch (error) {
      this.logger.error('이용료 작업 실패', error instanceof Error ? error.stack : String(error));
    }
  }

  /** 구독 만들기 → 체험 끝 안내 → 새 기간 청구서 → 미납 안내·요금제 내림 → 상태 정리. 운영자 화면에서도 돌릴 수 있다 */
  async runDaily(now = new Date()) {
    const missing = await this.prisma.academy.findMany({ where: { isDemo: false, subscription: null }, select: { id: true } });
    for (const academy of missing) await this.ensure(academy.id, now);

    const subscriptions = await this.prisma.academySubscription.findMany({
      where: { status: { not: SubscriptionStatus.CANCELED }, academy: { isDemo: false } },
      include: { academy: { select: { name: true, bizNo: true, plan: true } } },
    });
    let trialNotified = 0;
    let created = 0;
    for (const subscription of subscriptions) {
      if (await this.trialEndNotice(subscription, now)) trialNotified += 1;
      created += await this.billNewPeriods(subscription, now);
    }

    const { overdueNotified, finalNotified, downgraded } = await this.handleOverdue(now);

    const touched = await this.prisma.academySubscription.findMany({ where: { status: { not: SubscriptionStatus.CANCELED } }, select: { academyId: true } });
    for (const row of touched) await this.refreshStatus(row.academyId, now);
    return { subscriptions: subscriptions.length, trialNotified, created, overdueNotified, finalNotified, downgraded };
  }

  /**
   * 원장에게 이용료 안내: 원장 휴대폰으로 알림톡(승인 전·실패면 같은 내용 문자) + 가입 이메일.
   * 휴대폰·이메일이 모두 없으면 운영자에게 알려 직접 연락하게 한다. 화면(홈·요금제·이용료)에는 늘 보인다.
   */
  async notifyOwner(academyId: string, code: PlatformNoticeCode, values: Record<string, string>) {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { name: true, isDemo: true, owner: { select: { phone: true, email: true } } } });
    if (!academy || academy.isDemo) return { sms: false, email: false };
    const url = `${this.webBase()}/studio/plan`;
    const message = platformNoticeMessage(code, { 학원명: academy.name, ...values }, url);
    const phone = normalizePhone(academy.owner?.phone);
    let sms = false;
    if (phone) {
      const [outcome] = await this.messaging.dispatch(academyId, [{ kind: MessageKind.PLATFORM, message: { to: phone, ...this.messaging.compose(message) } }]);
      sms = Boolean(outcome?.ok);
    }
    const email = academy.owner?.email && !/\.(local|test)$/i.test(academy.owner.email) ? academy.owner.email : null;
    const mailed = email ? await this.mail.send([email], message.subject, `${message.text}\n\n이용료 보기: ${url}`) : false;
    if (!sms && !mailed) {
      void this.mail.notifyAdmins(
        `[에듀픽 이용료] ${academy.name} 원장에게 안내를 보내지 못했어요`,
        [`원장 휴대폰${phone ? '(발송 실패)' : '이 없고'}·메일${email ? '(발송 실패)' : '이 없어'} 아래 안내가 가지 않았어요. 전화로 알려 주세요.`, '', message.text, '', `${this.webBase()}/admin/academies/${academyId}`].join('\n'),
      );
    }
    return { sms, email: mailed };
  }

  /** 체험이 TRIAL_NOTICE_DAYS일 안에 끝나고 낼 돈이 있으면 한 번 안내 */
  private async trialEndNotice(subscription: Sub & { academy: { plan: AcademyPlan } }, now: Date) {
    if (subscription.trialNoticeAt || subscription.periodStart || !isTrialNoticeDue(subscription.trialEndsAt, now)) return false;
    const price = priceFor(subscription.academy.plan, subscription.customPrice);
    if (price.total === 0) return false;
    await this.prisma.academySubscription.update({ where: { id: subscription.id }, data: { trialNoticeAt: now } });
    await this.notifyOwner(subscription.academyId, 'PLATFORM_TRIAL_END', {
      체험종료일: dayText(new Date(subscription.trialEndsAt.getTime() - 1)),
      요금제: PLAN_LABEL[subscription.academy.plan],
      금액: won(price.total),
      청구일: dayText(subscription.trialEndsAt),
    });
    return true;
  }

  private async billNewPeriods(subscription: Sub & { academy: { name: string; bizNo: string | null; plan: AcademyPlan } }, now: Date) {
    const periods = periodsToBill(subscription.trialEndsAt, subscription.periodEnd, now);
    if (!periods.length) return 0;
    const { academy } = subscription;
    const price = priceFor(academy.plan, subscription.customPrice);
    const createdPeriods: typeof periods = [];
    for (const period of periods) {
      if (price.total > 0) {
        const result = await this.prisma.platformInvoice.createMany({
          data: [
            {
              academyId: subscription.academyId,
              academyName: academy.name,
              bizNo: academy.bizNo,
              plan: academy.plan,
              periodStart: period.start,
              periodEnd: period.end,
              supplyAmount: price.supply,
              vatAmount: price.vat,
              amount: price.total,
              dueDate: dueDateFor(period.start),
            },
          ],
          skipDuplicates: true,
        });
        if (result.count) createdPeriods.push(period);
      }
    }
    const last = periods[periods.length - 1];
    await this.prisma.academySubscription.update({ where: { id: subscription.id }, data: { periodStart: last.start, periodEnd: last.end } });
    // 서버가 멈춰 여러 달이 한꺼번에 생겨도 안내는 가장 최근 한 건만
    const latest = createdPeriods[createdPeriods.length - 1];
    if (latest) {
      await this.notifyOwner(subscription.academyId, 'PLATFORM_INVOICE', {
        요금제: PLAN_LABEL[academy.plan],
        기간: `${dayText(latest.start)} ~ ${dayText(new Date(latest.end.getTime() - 1))}`,
        금액: won(price.total),
        납부일: dayText(dueDateFor(latest.start)),
      });
    }
    return createdPeriods.length;
  }

  /**
   * 미납 안내 순서(다른 정기결제 서비스처럼 여러 번, 제한 전에 미리):
   * 납부일 다음 날 확인 요청 → 유예 마지막 날(셔틀: ‘내일부터 차량 잠김’, 기본: 한 번 더 확인 요청) → 셔틀은 요금제 내림 안내
   */
  private async handleOverdue(now: Date) {
    const unpaid = await this.prisma.platformInvoice.findMany({
      where: { status: PlatformInvoiceStatus.UNPAID, dueDate: { lt: now }, academyId: { not: null } },
      include: { academy: { select: { id: true, name: true, plan: true } } },
    });
    let overdueNotified = 0;
    let finalNotified = 0;
    let downgraded = 0;
    for (const invoice of unpaid) {
      const stage = overdueStage(invoice, now);
      const academy = invoice.academy;
      if (stage === 'NONE' || !academy) continue;
      const restrictsShuttle = academy.plan === AcademyPlan.PLUS && invoice.plan === AcademyPlan.PLUS;
      const downgradeOn = downgradeDateFor(invoice.dueDate);
      if (!invoice.overdueNotifiedAt) {
        await this.prisma.platformInvoice.update({ where: { id: invoice.id }, data: { overdueNotifiedAt: now } });
        overdueNotified += 1;
        await this.notifyOwner(academy.id, 'PLATFORM_OVERDUE', { 납부일: dayText(invoice.dueDate), 금액: won(invoice.amount) });
        void this.mail.notifyAdmins(`[에듀픽 이용료] ${academy.name} 미납 ${won(invoice.amount)}`, `납부일 ${kstDate(invoice.dueDate)} 지남. ${this.webBase()}/admin/billing`);
      } else if (stage === 'OVERDUE' && !invoice.finalNoticeAt && isFinalNoticeDue(invoice.dueDate, now)) {
        await this.prisma.platformInvoice.update({ where: { id: invoice.id }, data: { finalNoticeAt: now } });
        finalNotified += 1;
        if (restrictsShuttle) {
          await this.notifyOwner(academy.id, 'PLATFORM_SUSPEND_SOON', { 금액: won(invoice.amount), 제한일: dayText(downgradeOn) });
        } else {
          await this.notifyOwner(academy.id, 'PLATFORM_OVERDUE', { 납부일: dayText(invoice.dueDate), 금액: won(invoice.amount) });
        }
      }
      if (stage === 'DOWNGRADE' && !invoice.downgradedAt && restrictsShuttle) {
        await this.prisma.$transaction([
          this.prisma.academy.update({ where: { id: academy.id }, data: { plan: AcademyPlan.BASIC } }),
          this.prisma.platformInvoice.update({ where: { id: invoice.id }, data: { downgradedAt: now } }),
          this.prisma.adminAuditLog.create({
            data: {
              adminEmail: SYSTEM_ACTOR,
              action: 'academy.update',
              academyId: academy.id,
              targetType: 'academy',
              targetId: academy.id,
              reason: `이용료 미납(납부일 ${kstDate(invoice.dueDate)} + 유예 기간)으로 요금제 내림`,
              before: { plan: AcademyPlan.PLUS },
              after: { plan: AcademyPlan.BASIC },
            },
          }),
        ]);
        downgraded += 1;
        await this.notifyOwner(academy.id, 'PLATFORM_SUSPENDED', { 금액: won(invoice.amount) });
        void this.mail.notifyAdmins(`[에듀픽 이용료] ${academy.name} 미납으로 ${PLAN_LABEL.BASIC}로 내림`, `${this.webBase()}/admin/academies/${academy.id}`);
      }
    }
    return { overdueNotified, finalNotified, downgraded };
  }

  /** 상태: 해지 > 체험 > 미납 > 이용 중 */
  private async refreshStatus(academyId: string, now: Date) {
    const subscription = await this.prisma.academySubscription.findUnique({ where: { academyId } });
    if (!subscription) return;
    let status: SubscriptionStatus;
    if (subscription.canceledAt) status = SubscriptionStatus.CANCELED;
    else if (!subscription.periodStart && now < subscription.trialEndsAt) status = SubscriptionStatus.TRIAL;
    else {
      const unpaid = await this.prisma.platformInvoice.findMany({ where: { academyId, status: PlatformInvoiceStatus.UNPAID }, select: { status: true, dueDate: true } });
      status = unpaid.some((invoice) => overdueStage(invoice, now) !== 'NONE') ? SubscriptionStatus.PAST_DUE : SubscriptionStatus.ACTIVE;
    }
    if (status !== subscription.status) await this.prisma.academySubscription.update({ where: { academyId }, data: { status } });
  }

  // ─── 운영자 화면 ───

  async adminOverview(filter: 'open' | 'paid' | 'all' = 'open', now = new Date()) {
    const where: Prisma.PlatformInvoiceWhereInput =
      filter === 'paid'
        ? { status: { in: [PlatformInvoiceStatus.PAID, PlatformInvoiceStatus.VOID] } }
        : filter === 'all'
          ? {}
          : { status: { in: [PlatformInvoiceStatus.UNPAID, PlatformInvoiceStatus.REPORTED] } };
    const [invoices, byStatus, untaxed] = await Promise.all([
      this.prisma.platformInvoice.findMany({ where, orderBy: filter === 'open' ? [{ status: 'desc' }, { dueDate: 'asc' }] : { periodStart: 'desc' }, take: 300 }),
      this.prisma.academySubscription.groupBy({ by: ['status'], where: { academy: { isDemo: false } }, _count: true }),
      this.prisma.platformInvoice.count({ where: { status: PlatformInvoiceStatus.PAID, taxInvoiceAt: null } }),
    ]);
    const month = kstDate(now).slice(0, 7);
    const monthRows = await this.prisma.platformInvoice.findMany({ where: { status: { not: PlatformInvoiceStatus.VOID } }, select: { periodStart: true, amount: true, status: true } });
    const thisMonth = monthRows.filter((row) => kstDate(row.periodStart).startsWith(month));
    return {
      month,
      bank: this.bankAccount(),
      prices: PLAN_PRICES,
      subscriptions: Object.fromEntries(byStatus.map((row) => [row.status, row._count])),
      thisMonth: {
        billed: thisMonth.reduce((sum, row) => sum + row.amount, 0),
        paid: thisMonth.filter((row) => row.status === PlatformInvoiceStatus.PAID).reduce((sum, row) => sum + row.amount, 0),
      },
      untaxed,
      invoices: invoices.map((invoice) => ({ ...invoice, stage: overdueStage(invoice, now), downgradeOn: kstDate(downgradeDateFor(invoice.dueDate)) })),
    };
  }

  /** 운영자 학원 상세의 이용료 영역 */
  async adminForAcademy(academyId: string, now = new Date()) {
    const subscription = await this.ensure(academyId, now);
    const academy = await this.prisma.academy.findUniqueOrThrow({ where: { id: academyId }, select: { plan: true } });
    const invoices = await this.prisma.platformInvoice.findMany({ where: { academyId }, orderBy: { periodStart: 'desc' }, take: 24 });
    return {
      subscription,
      nextCharge: subscription ? this.nextCharge(subscription, academy.plan) : null,
      invoices: invoices.map((invoice) => ({ ...invoice, stage: overdueStage(invoice, now) })),
    };
  }

  async adminInvoiceAction(adminEmail: string, invoiceId: string, dto: InvoiceAction, now = new Date()) {
    const invoice = await this.prisma.platformInvoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException('청구서를 찾을 수 없어요.');
    let data: Prisma.PlatformInvoiceUpdateInput;
    switch (dto.action) {
      case 'CONFIRM':
        if (invoice.status === PlatformInvoiceStatus.PAID) throw new BadRequestException('이미 입금 확인했어요.');
        data = { status: PlatformInvoiceStatus.PAID, paidAt: now, confirmedBy: adminEmail };
        break;
      case 'UNCONFIRM':
        if (invoice.status !== PlatformInvoiceStatus.PAID && invoice.status !== PlatformInvoiceStatus.VOID) throw new BadRequestException('입금 확인·취소된 청구서만 되돌릴 수 있어요.');
        data = { status: invoice.reportedAt ? PlatformInvoiceStatus.REPORTED : PlatformInvoiceStatus.UNPAID, paidAt: null, confirmedBy: null };
        break;
      case 'VOID':
        if (invoice.status === PlatformInvoiceStatus.PAID) throw new BadRequestException('입금 확인한 청구서는 먼저 되돌려 주세요.');
        data = { status: PlatformInvoiceStatus.VOID, confirmedBy: adminEmail };
        break;
      case 'TAX_INVOICE':
        data = { taxInvoiceAt: invoice.taxInvoiceAt ? null : now };
        break;
    }
    if (dto.memo !== undefined) data.memo = dto.memo.trim() || null;
    const updated = await this.prisma.platformInvoice.update({ where: { id: invoiceId }, data });
    await this.prisma.adminAuditLog.create({
      data: {
        adminEmail,
        action: `platformInvoice.${dto.action.toLowerCase()}`,
        academyId: invoice.academyId,
        targetType: 'platformInvoice',
        targetId: invoiceId,
        reason: dto.reason.trim(),
        before: { status: invoice.status, taxInvoiceAt: invoice.taxInvoiceAt?.toISOString() ?? null },
        after: { status: updated.status, taxInvoiceAt: updated.taxInvoiceAt?.toISOString() ?? null },
      },
    });
    let restored = false;
    if (invoice.academyId) {
      // 미납으로 내린 요금제는 그 청구서가 해결되면(입금·면제) 되돌린다
      if ((updated.status === PlatformInvoiceStatus.PAID || updated.status === PlatformInvoiceStatus.VOID) && invoice.downgradedAt) {
        restored = await this.restorePlan(adminEmail, invoice);
      }
      await this.refreshStatus(invoice.academyId, now);
    }
    return { ok: true, status: updated.status, restored };
  }

  private async restorePlan(adminEmail: string, invoice: PlatformInvoice) {
    const academy = invoice.academyId ? await this.prisma.academy.findUnique({ where: { id: invoice.academyId }, select: { plan: true } }) : null;
    if (!academy || academy.plan !== AcademyPlan.BASIC || invoice.plan !== AcademyPlan.PLUS) return false;
    // 다른 미납 청구서 때문에 내린 것이 남아 있으면 그대로 둔다
    const stillDown = await this.prisma.platformInvoice.count({ where: { academyId: invoice.academyId, id: { not: invoice.id }, status: PlatformInvoiceStatus.UNPAID, downgradedAt: { not: null } } });
    if (stillDown) return false;
    await this.prisma.$transaction([
      this.prisma.academy.update({ where: { id: invoice.academyId! }, data: { plan: AcademyPlan.PLUS } }),
      this.prisma.platformInvoice.update({ where: { id: invoice.id }, data: { downgradedAt: null } }),
      this.prisma.adminAuditLog.create({
        data: {
          adminEmail,
          action: 'academy.update',
          academyId: invoice.academyId,
          targetType: 'academy',
          targetId: invoice.academyId!,
          reason: '미납으로 내렸던 요금제를 입금 확인 뒤 되돌림',
          before: { plan: AcademyPlan.BASIC },
          after: { plan: AcademyPlan.PLUS },
        },
      }),
    ]);
    return true;
  }

  async adminUpdateSubscription(adminEmail: string, academyId: string, dto: SubscriptionUpdate, now = new Date()) {
    const subscription = await this.ensure(academyId, now);
    if (!subscription) throw new BadRequestException('체험 학원에는 이용료가 없어요.');
    const data: Prisma.AcademySubscriptionUpdateInput = {};
    if (dto.customPrice !== undefined) data.customPrice = dto.customPrice;
    if (dto.trialEndsAt !== undefined) {
      if (subscription.periodStart) throw new BadRequestException('체험이 이미 끝나 첫 청구를 했어요. 체험 기간은 바꿀 수 없어요.');
      const date = new Date(`${dto.trialEndsAt}T00:00:00+09:00`);
      if (Number.isNaN(date.getTime())) throw new BadRequestException('날짜를 확인해 주세요.');
      data.trialEndsAt = date;
    }
    if (dto.canceled === true && !subscription.canceledAt) {
      data.canceledAt = now;
      data.status = SubscriptionStatus.CANCELED;
    }
    if (dto.canceled === false && subscription.canceledAt) {
      data.canceledAt = null;
      // 해지했던 동안의 달은 청구하지 않는다: 지금 기간부터 다시 센다
      if (subscription.periodEnd && subscription.periodEnd <= now) {
        let k = 0;
        while (periodAt(subscription.trialEndsAt, k + 1).start <= now && k < 1200) k += 1;
        const current = periodAt(subscription.trialEndsAt, k);
        data.periodStart = addMonthsKst(current.start, -1);
        data.periodEnd = current.start;
      }
    }
    if (!Object.keys(data).length) throw new BadRequestException('바뀐 내용이 없어요.');
    const updated = await this.prisma.academySubscription.update({ where: { academyId }, data });
    await this.prisma.adminAuditLog.create({
      data: {
        adminEmail,
        action: 'subscription.update',
        academyId,
        targetType: 'subscription',
        targetId: subscription.id,
        reason: dto.reason.trim(),
        before: { customPrice: subscription.customPrice, trialEndsAt: kstDate(subscription.trialEndsAt), canceled: Boolean(subscription.canceledAt) },
        after: { customPrice: updated.customPrice, trialEndsAt: kstDate(updated.trialEndsAt), canceled: Boolean(updated.canceledAt) },
      },
    });
    await this.refreshStatus(academyId, now);
    return { ok: true };
  }
}

const STUDIO_INVOICE_SELECT = {
  id: true,
  plan: true,
  periodStart: true,
  periodEnd: true,
  supplyAmount: true,
  vatAmount: true,
  amount: true,
  status: true,
  dueDate: true,
  reportedAt: true,
  depositorName: true,
  paidAt: true,
  taxInvoiceAt: true,
  downgradedAt: true,
} satisfies Prisma.PlatformInvoiceSelect;
