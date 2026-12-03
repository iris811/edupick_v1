"use client";

import { use, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bus, Check, ChevronRight, CircleCheck, Copy, House, Phone, SearchX } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { EmptyState, Skeleton, StickyActionBar } from "@/components/ui/Layout";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";

interface PublicInvoice {
  academy: {
    name: string;
    phone: string | null;
    bankName: string | null;
    bankAccount: string | null;
    bankHolder: string | null;
  };
  studentName: string;
  billingMonth: string;
  /** 추가 청구 항목 이름(월 수강료면 null) */
  title: string | null;
  /** 차량을 타는 원생이면(PLUS 요금제) 차량 현황 링크 */
  shuttlePath: string | null;
  /** 학부모 페이지(자녀별 공지·납부 내역·납입증명서) */
  familyPath: string | null;
  amount: number;
  baseAmount: number | null;
  discountAmount: number;
  adjustmentNote: string | null;
  dueDate: string | null;
  status: "UNPAID" | "REPORTED" | "PAID";
  reportedAt: string | null;
  depositorName: string | null;
  paidAt: string | null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json" },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "요청에 실패했어요.");
  return body as T;
}

const monthLabel = (month: string) => {
  const [year, m] = month.split("-");
  return `${year}년 ${Number(m)}월`;
};
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(value));

/** 학부모가 알림톡·문자 링크로 여는 결제 안내 페이지. 로그인·앱 설치 없음 */
export default function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const queryClient = useQueryClient();
  const queryKey = ["public-invoice", token];
  const invoice = useQuery({
    queryKey,
    queryFn: () => request<PublicInvoice>(`/public/invoices/${encodeURIComponent(token)}`),
    retry: false,
  });
  const [depositor, setDepositor] = useState("");
  const [copied, setCopied] = useState(false);
  // 입금자명은 학생 이름이 기본(학원이 통장에서 누구 돈인지 바로 알 수 있게)
  const studentName = invoice.data?.studentName;
  useEffect(() => {
    if (studentName) setDepositor((current) => current || studentName);
  }, [studentName]);

  const report = useMutation({
    mutationFn: () =>
      request<PublicInvoice>(`/public/invoices/${encodeURIComponent(token)}/report`, {
        method: "POST",
        body: JSON.stringify({ depositorName: depositor.trim() }),
      }),
    onSuccess: (data) => queryClient.setQueryData(queryKey, data),
  });

  const copyAccount = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // 클립보드가 막힌 브라우저: 계좌번호를 길게 눌러 복사할 수 있게 그대로 보여 준다
    }
  };

  const data = invoice.data;
  const waitingForDeposit = data?.status === "UNPAID";

  return (
    <main id="main-content" className={`mx-auto min-h-screen max-w-lg px-4 pt-8 ${waitingForDeposit ? "pb-32" : "pb-12"}`}>
      {invoice.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-36" />
          <Skeleton className="h-32" />
        </div>
      ) : null}

      {invoice.error ? (
        <EmptyState
          icon={<SearchX size={22} />}
          title="결제 안내를 찾을 수 없어요"
          description="링크가 바뀌었거나 취소된 청구예요. 학원에 문의해 주세요."
        />
      ) : null}

      {data ? (
        <>
          <p className="text-sm font-semibold text-text-secondary">{data.academy.name}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">{data.title ?? `${monthLabel(data.billingMonth)} 수강료`} 안내</h1>

          <Card className="mt-5">
            <p className="text-sm text-text-secondary">{data.studentName} 학생</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-text-primary">{data.amount.toLocaleString("ko-KR")}원</p>
            {data.baseAmount && data.baseAmount !== data.amount ? (
              <p className="mt-1 text-sm text-text-secondary">
                정가 {data.baseAmount.toLocaleString("ko-KR")}원{data.adjustmentNote ? ` · ${data.adjustmentNote}` : ""}
              </p>
            ) : data.adjustmentNote ? (
              <p className="mt-1 text-sm text-text-secondary">{data.adjustmentNote}</p>
            ) : null}
            {data.dueDate && data.status !== "PAID" ? (
              <p className="mt-2 text-sm text-text-secondary">{dateLabel(data.dueDate)}까지 보내 주세요</p>
            ) : null}
          </Card>

          {data.status === "PAID" ? (
            <Card className="mt-3 flex items-center gap-3">
              <CircleCheck size={28} className="shrink-0 text-success" />
              <div>
                <p className="text-base font-semibold text-text-primary">납부가 끝났어요</p>
                <p className="mt-0.5 text-sm text-text-secondary">
                  {data.paidAt ? `${dateLabel(data.paidAt)}에 ` : ""}학원에서 입금을 확인했어요. 감사합니다.
                </p>
              </div>
            </Card>
          ) : (
            <>
              <Card className="mt-3">
                <p className="text-base font-semibold text-text-primary">입금 계좌</p>
                {data.academy.bankAccount ? (
                  <>
                    <div className="mt-3 rounded-xl bg-surface-muted px-4 py-3.5">
                      <p className="text-sm text-text-secondary">{data.academy.bankName}</p>
                      <p className="mt-0.5 select-all text-lg font-bold tabular-nums tracking-wide text-text-primary">
                        {data.academy.bankAccount}
                      </p>
                      <p className="mt-0.5 text-sm text-text-secondary">예금주 {data.academy.bankHolder}</p>
                    </div>
                    <Button
                      variant="secondary"
                      className="mt-3 w-full"
                      onClick={() => copyAccount(`${data.academy.bankName} ${data.academy.bankAccount}`)}
                    >
                      {copied ? <Check size={18} /> : <Copy size={18} />}
                      {copied ? "복사했어요" : "계좌번호 복사"}
                    </Button>
                    <p className="mt-3 text-sm leading-6 text-text-secondary">입금자명은 <b className="text-text-primary">학생 이름({data.studentName})</b>으로 해 주세요.</p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-text-secondary">계좌 정보가 아직 없어요. 학원에 문의해 주세요.</p>
                )}
              </Card>

              {data.status === "REPORTED" ? (
                <Notice tone="warning" className="mt-3">
                  <b>입금 알림을 보냈어요.</b> 입금자 {data.depositorName} · 학원에서 확인하면 ‘납부 완료’로 바뀌어요.
                </Notice>
              ) : (
                <Card className="mt-3">
                  <p className="text-base font-semibold text-text-primary">입금하셨나요?</p>
                  <p className="mt-1 text-sm text-text-secondary">입금자명을 확인하고 아래 버튼을 누르면 학원에 바로 알려 드려요. 다른 이름으로 보냈다면 그 이름으로 고쳐 주세요.</p>
                  <Field label="입금자명" className="mt-4">
                    <Input placeholder={`예: ${data.studentName}`} maxLength={30} value={depositor} onChange={(e) => setDepositor(e.target.value)} />
                  </Field>
                  {report.error instanceof Error ? (
                    <Notice tone="danger" className="mt-3">
                      {report.error.message}
                    </Notice>
                  ) : null}
                </Card>
              )}
            </>
          )}

          {data.shuttlePath ? (
            <a href={data.shuttlePath} className="mt-3 flex min-h-14 items-center gap-3 rounded-2xl bg-surface px-4 py-3 shadow-card hover:bg-surface-muted">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <Bus size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-text-primary">오늘 차량 승하차 보기</span>
                <span className="block text-sm text-text-secondary">탔을 때·내렸을 때는 카카오톡으로도 알려 드려요</span>
              </span>
            </a>
          ) : null}
          {data.familyPath ? (
            <a href={data.familyPath} className="mt-3 flex min-h-14 items-center gap-3 rounded-2xl bg-surface px-4 py-3 shadow-card hover:bg-surface-muted">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <House size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-text-primary">학원 소식·납부 내역 보기</span>
                <span className="block text-sm text-text-secondary">공지, 지난 납부, 연말정산 교육비 납입증명서</span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
            </a>
          ) : null}
          {data.academy.phone ? (
            <a
              href={`tel:${data.academy.phone}`}
              className="mt-6 flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-medium text-text-secondary hover:bg-black/5"
            >
              <Phone size={16} /> 학원에 전화하기 {data.academy.phone}
            </a>
          ) : null}
          <p className="mt-4 text-center text-xs text-text-tertiary">
            에듀픽으로 보낸 안내예요 ·{" "}
            <a href="/privacy" className="underline underline-offset-2 hover:text-text-secondary">개인정보처리방침</a>
          </p>

          {waitingForDeposit ? (
            <StickyActionBar aboveTabBar={false}>
              <Button size="lg" className="w-full" disabled={!depositor.trim() || report.isPending} onClick={() => report.mutate()}>
                {report.isPending ? "보내는 중…" : depositor.trim() ? "입금했어요" : "입금자명을 적어 주세요"}
              </Button>
            </StickyActionBar>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
