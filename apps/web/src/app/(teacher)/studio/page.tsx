"use client";

import Link from "next/link";
import { type ReactNode, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BellRing, CreditCard, Bus, CalendarCheck, CalendarX2, Check, ChevronRight, ClipboardList, LifeBuoy, Megaphone, ReceiptText, UserPlus, UserRound, Users, UsersRound, WalletCards } from "lucide-react";
import { BankAccountSheet } from "@/components/teacher/BankAccountSheet";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { type AcceptedWaitlistEntry, canManage, currentMonth, type InvoiceBoard, monthLabel, ROLE_LABEL, type SeatSlot, type StudioAcademy, won } from "@/lib/studio";
import { planAllows, planBadge, requiredPlan } from "@/lib/plans";
import { daysUntil, kstDay, useStudioSubscription } from "@/lib/subscription";
import { cn } from "@/lib/utils";

interface SetupStep {
  title: string;
  description: string;
  done: boolean;
  action: { label: string; href?: string; onClick?: () => void };
}

/** 처음 쓰는 강사용 단계 목록. 다음 단계 하나만 강조 버튼으로 보여 준다 */
function SetupChecklist({ steps }: { steps: SetupStep[] }) {
  const nextIndex = steps.findIndex((step) => !step.done);
  const doneCount = steps.filter((step) => step.done).length;

  return (
    <Card padding="none" className="mt-5 overflow-hidden">
      <div className="px-5 pt-5">
        <p className="text-sm font-semibold text-primary">
          시작하기 {doneCount}/{steps.length}
        </p>
        <h2 className="mt-1 text-lg font-bold text-text-primary">첫 수강료 안내까지 {steps.length - doneCount}단계 남았어요</h2>
      </div>
      <ol className="mt-3">
        {steps.map((step, index) => {
          const isNext = index === nextIndex;
          return (
            <li key={step.title} className={cn("flex gap-3 border-t border-line px-5 py-4", isNext && "bg-primary-soft/50")}>
              <span
                className={cn(
                  "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                  step.done ? "bg-success text-white" : isNext ? "bg-primary text-white" : "bg-background text-text-tertiary"
                )}
                aria-hidden="true"
              >
                {step.done ? <Check size={15} strokeWidth={3} /> : index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("text-[15px] font-semibold", step.done ? "text-text-tertiary line-through" : "text-text-primary")}>
                  {step.title}
                  <span className="sr-only">{step.done ? " (완료)" : ""}</span>
                </p>
                {!step.done ? <p className="mt-0.5 text-sm leading-6 text-text-secondary">{step.description}</p> : null}
                {isNext ? (
                  step.action.href ? (
                    <ButtonLink href={step.action.href} className="mt-3 w-full">
                      {step.action.label}
                    </ButtonLink>
                  ) : (
                    <Button className="mt-3 w-full" onClick={step.action.onClick}>
                      {step.action.label}
                    </Button>
                  )
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function TodoRow({
  href,
  icon,
  title,
  description,
  tone,
  badge,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  description: string;
  tone: "warning" | "danger" | "info";
  /** 요금제 표시 등 */
  badge?: string;
}) {
  const toneClass = { warning: "bg-warning-soft text-warning", danger: "bg-danger-soft text-danger", info: "bg-primary-soft text-primary" }[tone];
  return (
    <Link href={href} className="flex min-h-16 items-center gap-3 rounded-2xl bg-surface px-4 py-3 shadow-card hover:bg-surface-muted">
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", toneClass)}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-text-primary">
          {title}
          {badge ? <span className="ml-1.5 rounded-full bg-primary-soft px-2 py-0.5 align-[2px] text-[11px] font-bold text-primary">{badge}</span> : null}
        </span>
        <span className="block text-sm text-text-secondary">{description}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
    </Link>
  );
}

function StudioHome({ academy }: { academy: StudioAcademy }) {
  const month = currentMonth();
  const [bankOpen, setBankOpen] = useState(false);
  const board = useQuery({
    queryKey: ["studio-invoices", academy.id, month],
    queryFn: () => api.get<InvoiceBoard>(`/studio/academies/${academy.id}/invoices`, { month }),
  });

  const slots = useQuery({
    queryKey: ["studio-slots", academy.id],
    queryFn: () => api.get<SeatSlot[]>(`/studio/academies/${academy.id}/slots`),
  });
  const joinRequests = useQuery({
    queryKey: ["academy-join-requests", academy.id],
    queryFn: () => api.get<Array<{ id: string }>>(`/studio/academies/${academy.id}/join-requests`),
  });
  const accepted = useQuery({
    queryKey: ["studio-waitlist-accepted", academy.id],
    queryFn: () => api.get<AcceptedWaitlistEntry[]>(`/studio/academies/${academy.id}/waitlist/accepted`),
  });

  const subscription = useStudioSubscription(academy.id, !academy.isDemo);

  if (board.isLoading) return <Skeleton className="mt-5 h-64" />;

  const acceptedCount = accepted.data?.length ?? 0;
  // 대기자가 있는데 아직 알리지 않은 빈자리
  const seatsToOffer = (slots.data ?? []).filter((slot) => slot.openSeats > 0 && slot.waitingCount > 0 && !slot.offer);
  const newApplications = (slots.data ?? []).reduce((sum, slot) => sum + (slot.newApplications ?? 0), 0);

  const summary = board.data?.summary;
  // 수강료가 있어 바로 청구할 수 있는 원생만 센다
  // 지금 보내야 하는 원생만(다음 달부터 시작하는 원생은 할 일이 아니다)
  const notBilled = board.data?.notBilled.filter((student) => student.fee != null && !student.startsLater).length ?? 0;
  const noFee = board.data?.notBilled.filter((student) => student.fee == null && !student.startsLater).length ?? 0;
  const steps: SetupStep[] = [
    {
      title: "학원 등록",
      description: "",
      done: true,
      action: { label: "" },
    },
    {
      title: "입금 계좌 등록",
      description: "학부모 결제 안내 페이지에 보일 계좌예요.",
      done: academy.hasBankAccount,
      action: { label: "계좌 등록하기", onClick: () => setBankOpen(true) },
    },
    {
      title: "원생 등록",
      description: "이름과 학부모 휴대폰만 있으면 돼요. 엑셀에서 붙여넣을 수도 있어요.",
      done: academy.activeStudentCount > 0,
      action: { label: "원생 등록하기", href: "/studio/roster" },
    },
    {
      title: `${monthLabel(month)} 청구서 보내기`,
      description: "버튼 한 번으로 학부모 모두에게 카카오톡 납부 안내가 가요.",
      done: (summary?.count ?? 0) > 0,
      action: { label: "청구서 보내러 가기", href: "/studio/billing" },
    },
  ];
  const setupDone = steps.every((step) => step.done);

  const joinCount = joinRequests.data?.length ?? 0;

  return (
    <>
      {academy.onboardingStep ? (
        <Link href="/studio/start" className="mt-5 flex items-center gap-3 rounded-2xl bg-primary-soft px-4 py-3 hover:opacity-90">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-text-primary">학원 설정 이어서 하기 ({academy.onboardingStep - 1}/5 완료)</span>
            <span className="block text-sm text-text-secondary">수강료 받는 날, 원생, 입금 계좌, 선생님 초대</span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
        </Link>
      ) : null}
      <SubscriptionNotice data={subscription.data} />
      {joinCount > 0 ? (
        <div className="mt-3">
          <TodoRow
            href="/studio/team"
            tone="warning"
            icon={<UserPlus size={20} />}
            title={`합류 요청 ${joinCount}건`}
            description="같은 학원 선생님이 함께 쓰고 싶대요. 확인하고 승인해 주세요."
          />
        </div>
      ) : null}
      {!setupDone ? <SetupChecklist steps={steps} /> : null}

      {setupDone && summary ? (
        <>
          <Link href="/studio/billing" className="mt-5 block rounded-2xl bg-surface p-5 shadow-card hover:bg-surface-muted">
            <p className="text-sm text-text-secondary">{academy.name} · {monthLabel(month)} 아직 받을 돈</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-text-primary">{won(summary.outstandingAmount)}</p>
            {board.data && board.data.extras.outstandingAmount > 0 ? (
              <p className="mt-1 text-sm text-text-secondary">+ 추가 청구(대회비 등) {won(board.data.extras.outstandingAmount)}</p>
            ) : null}
            <p className="mt-2 text-sm text-text-secondary">
              {summary.count}건 중 <span className="font-semibold text-success">{summary.paidCount}건 완납</span> · 재원생 {academy.activeStudentCount}명
            </p>
          </Link>

          <Section title="오늘 할 일">
            <div className="space-y-2">
              {summary.failedCount > 0 ? (
                <TodoRow
                  href="/studio/billing"
                  tone="danger"
                  icon={<AlertTriangle size={20} />}
                  title={`발송 실패 ${summary.failedCount}건`}
                  description="번호를 확인하고 다시 보내 주세요."
                />
              ) : null}
              {board.data && board.data.extras.failedCount + board.data.extras.reportedCount > 0 ? (
                <TodoRow
                  href="/studio/billing?view=extra"
                  tone={board.data.extras.failedCount ? "danger" : "warning"}
                  icon={<ReceiptText size={20} />}
                  title={
                    board.data.extras.failedCount
                      ? `추가 청구 발송 실패 ${board.data.extras.failedCount}건`
                      : `추가 청구 입금 알림 ${board.data.extras.reportedCount}건`
                  }
                  description={board.data.extras.failedCount ? "번호를 확인하고 다시 보내 주세요." : "통장을 보고 ‘입금 확인’을 눌러 주세요."}
                />
              ) : null}
              {acceptedCount > 0 ? (
                <TodoRow
                  href="/studio/waitlist"
                  tone="warning"
                  icon={<UserPlus size={20} />}
                  title={`대기자 수락 ${acceptedCount}건`}
                  description="원생으로 등록하고 확정 안내를 보내 주세요."
                />
              ) : null}
              {newApplications > 0 ? (
                <TodoRow
                  href="/studio/waitlist"
                  tone="info"
                  icon={<Users size={20} />}
                  title={`새 대기 신청 ${newApplications}건`}
                  description="학부모가 링크로 신청했어요. 타임별 대기자에서 확인해 주세요."
                />
              ) : null}
              {seatsToOffer.length > 0 ? (
                <TodoRow
                  href="/studio/waitlist"
                  tone="info"
                  icon={<Users size={20} />}
                  title={seatsToOffer.length === 1 ? `${seatsToOffer[0].label} 빈자리 ${seatsToOffer[0].openSeats}` : `빈자리 있는 타임 ${seatsToOffer.length}개`}
                  description={`대기 ${seatsToOffer.reduce((sum, slot) => sum + slot.waitingCount, 0)}명에게 한 번에 알릴 수 있어요.`}
                />
              ) : null}
              {summary.reportedCount > 0 ? (
                <TodoRow
                  href="/studio/billing"
                  tone="warning"
                  icon={<WalletCards size={20} />}
                  title={`입금 알림 ${summary.reportedCount}건 확인하기`}
                  description="통장을 보고 ‘입금 확인’을 눌러 주세요."
                />
              ) : null}
              {notBilled > 0 ? (
                <TodoRow
                  href="/studio/billing?bill=1"
                  tone="info"
                  icon={<ReceiptText size={20} />}
                  title={`${monthLabel(month)} 납부 안내 안 보낸 원생 ${notBilled}명`}
                  description="금액을 확인하고 학부모에게 카카오톡으로 보내요."
                />
              ) : null}
              {noFee > 0 ? (
                <TodoRow
                  href="/studio/roster"
                  tone="warning"
                  icon={<ReceiptText size={20} />}
                  title={`수강료가 없는 원생 ${noFee}명`}
                  description="수강료를 넣어야 청구할 수 있어요."
                />
              ) : null}
              {summary.overdueCount > 0 ? (
                <TodoRow
                  href="/studio/billing"
                  tone="danger"
                  icon={<BellRing size={20} />}
                  title={`납부일 지난 미납 ${summary.overdueCount}명`}
                  description={academy.autoRemindEnabled ? "미납 자동 안내가 켜져 있어요. 직접 다시 안내할 수도 있어요." : "납부일이 지났어요. 한 번에 다시 안내하거나 자동 안내를 켤 수 있어요."}
                />
              ) : null}
              {summary.reportedCount === 0 && notBilled === 0 && noFee === 0 && summary.overdueCount === 0 && summary.failedCount === 0 && acceptedCount === 0 && seatsToOffer.length === 0 && newApplications === 0 && (board.data?.extras.failedCount ?? 0) + (board.data?.extras.reportedCount ?? 0) === 0 ? (
                <p className="rounded-2xl bg-surface px-4 py-6 text-center text-sm text-text-secondary shadow-card">
                  {summary.unpaidCount > 0
                    ? `밀린 일이 없어요. 납부일을 기다리는 원생이 ${summary.unpaidCount}명 있어요.`
                    : "밀린 일이 없어요. 이번 달 수강료를 모두 받았어요."}
                </p>
              ) : null}
            </div>
          </Section>
        </>
      ) : null}

      <Section title="바로 가기">
        <div className="space-y-2">
          <TodoRow href="/studio/attendance" tone="info" icon={<CalendarCheck size={20} />} title="오늘 출결 체크하기" description="결석한 원생은 학부모에게 바로 알릴 수 있어요" />
          <TodoRow
            href="/studio/shuttle"
            tone="info"
            icon={<Bus size={20} />}
            title="차량 운행·승하차 알림"
            description="인솔 선생님이 누르면 학부모에게 바로 카톡으로"
            badge={planAllows(academy, "SHUTTLE") ? undefined : planBadge(requiredPlan("SHUTTLE"))}
          />
          <TodoRow href="/studio/waitlist" tone="info" icon={<Users size={20} />} title="타임·대기자 관리" description="빈자리가 생기면 대기자에게 한 번에 알려요" />
          <TodoRow href="/studio/notice?change=1" tone="info" icon={<CalendarX2 size={20} />} title="휴강·수업 변경 알리기" description="그날 수업이 있는 반 학부모에게 바로 알려요" />
          <TodoRow href="/studio/notice" tone="info" icon={<Megaphone size={20} />} title="공지 보내기" description="준비물, 행사, 학원 소식을 학부모 휴대폰으로" />
          <TodoRow href="/studio/team" tone="info" icon={<UsersRound size={20} />} title="선생님 초대·담당 반" description="학원 관리자·관리자·강사가 같은 학원을 함께 써요" />
          <TodoRow href="/studio/support" tone="info" icon={<LifeBuoy size={20} />} title="운영팀에 요청하기" description="직접 고치기 어려운 데이터 수정, 궁금한 점을 남겨요" />
        </div>
      </Section>

      <BankAccountSheet key={`${academy.id}-${bankOpen}`} academy={academy} open={bankOpen} onClose={() => setBankOpen(false)} />
    </>
  );
}

/** 이용료: 입금 전 청구서가 있거나 무료 체험이 7일 안에 끝날 때만 */
function SubscriptionNotice({ data }: { data: ReturnType<typeof useStudioSubscription>["data"] }) {
  if (!data?.subscription) return null;
  const due = data.invoices.filter((invoice) => invoice.status === "UNPAID");
  if (due.length) {
    const overdue = due.some((invoice) => invoice.overdue);
    const total = due.reduce((sum, invoice) => sum + invoice.amount, 0);
    return (
      <div className="mt-3">
        <TodoRow
          href="/studio/plan"
          tone={overdue ? "danger" : "warning"}
          icon={<CreditCard size={20} />}
          title={overdue ? `에듀픽 이용료 납부일이 지났어요 · ${won(total)}` : `에듀픽 이용료 ${won(total)}`}
          description={overdue ? "입금하고 ‘입금했어요’를 눌러 주세요." : `납부일 ${kstDay(due[0].dueDate)}. 계좌로 보내고 ‘입금했어요’를 눌러 주세요.`}
        />
      </div>
    );
  }
  const sub = data.subscription;
  const left = daysUntil(sub.trialEndsAt);
  if (sub.status === "TRIAL" && left <= 7 && data.nextCharge && data.nextCharge.total > 0) {
    return (
      <div className="mt-3">
        <TodoRow
          href="/studio/plan"
          tone="info"
          icon={<CreditCard size={20} />}
          title={left <= 1 ? "무료 체험이 오늘 끝나요" : `무료 체험 ${left}일 남았어요`}
          description={`${kstDay(data.nextCharge.date)}부터 월 ${won(data.nextCharge.total)}(부가세 포함)이 청구돼요.`}
        />
      </div>
    );
  }
  return null;
}

/** 강사 홈: 담당 반과 강사가 쓰는 화면만(수납·차량·대기는 학원 관리자·관리자) */
function TeacherHome({ academy }: { academy: StudioAcademy }) {
  return (
    <>
      <Card className="mt-5">
        <p className="text-sm text-text-secondary">
          {academy.name} · {ROLE_LABEL[academy.myRole]}
        </p>
        <p className="mt-1 text-lg font-bold text-text-primary">
          {academy.classes.length ? `담당 반 ${academy.classes.length}개` : "아직 담당 반이 없어요"}
        </p>
        {academy.classes.length ? (
          <p className="mt-1 text-sm text-text-secondary">{academy.classes.map((item) => item.name).join(", ")}</p>
        ) : (
          <p className="mt-1 text-sm leading-6 text-text-secondary">학원 관리자가 ‘선생님 초대·담당 반’에서 반을 정해 주면 그 반 원생의 출결과 공지를 쓸 수 있어요.</p>
        )}
      </Card>
      <Section title="바로 가기">
        <div className="space-y-2">
          <TodoRow href="/studio/attendance" tone="info" icon={<CalendarCheck size={20} />} title="오늘 출결 체크하기" description="결석한 원생은 학부모에게 바로 알릴 수 있어요" />
          <TodoRow href="/studio/roster" tone="info" icon={<ClipboardList size={20} />} title="담당 반 원생 보기" description="이름, 반, 학부모 연락처를 확인해요" />
          <TodoRow href="/studio/notice?change=1" tone="info" icon={<CalendarX2 size={20} />} title="휴강·수업 변경 알리기" description="담당 반 학부모에게 바로 알려요" />
          <TodoRow href="/studio/notice" tone="info" icon={<Megaphone size={20} />} title="공지 보내기" description="담당 반 학부모에게 준비물, 행사 안내를" />
          <TodoRow href="/studio/support" tone="info" icon={<LifeBuoy size={20} />} title="운영팀에 요청하기" description="직접 고치기 어려운 데이터 수정, 궁금한 점을 남겨요" />
        </div>
      </Section>
    </>
  );
}

export default function StudioPage() {
  return (
    <StudioPageShell
      title="홈"
      description="오늘 처리할 일부터 보여 드려요."
      action={
        <Link
          href="/studio/account"
          aria-label="계정"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full text-text-secondary hover:bg-black/5 hover:text-text-primary"
        >
          <UserRound size={22} />
        </Link>
      }
    >
      {(academy) => (canManage(academy) ? <StudioHome key={academy.id} academy={academy} /> : <TeacherHome key={academy.id} academy={academy} />)}
    </StudioPageShell>
  );
}
