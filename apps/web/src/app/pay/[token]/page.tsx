"use client";

import { use, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CircleCheck, Copy, Landmark, Phone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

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
  amount: number;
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
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "요청에 실패했습니다.");
  return body as T;
}

const monthLabel = (month: string) => {
  const [year, m] = month.split("-");
  return `${year}년 ${Number(m)}월`;
};
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(value));

/** 학부모가 알림톡/문자 링크로 여는 결제 안내 페이지. 로그인·앱 설치 없음. */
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
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // 클립보드 접근이 막힌 브라우저: 길게 눌러 복사하도록 화면에 그대로 노출됨
    }
  };

  const data = invoice.data;

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <main className="mx-auto max-w-md">
        {invoice.isLoading ? <div className="soft-card h-80 animate-pulse rounded-[30px]" /> : null}

        {invoice.error ? (
          <Card className="py-12 text-center">
            <p className="font-semibold text-text-primary">결제 안내를 찾을 수 없습니다</p>
            <p className="mt-2 text-sm text-text-secondary">링크가 만료되었거나 취소된 청구입니다. 학원에 문의해 주세요.</p>
          </Card>
        ) : null}

        {data ? (
          <>
            <p className="text-center text-sm font-semibold text-text-secondary">{data.academy.name}</p>
            <h1 className="display-font mt-1 text-center text-2xl font-bold tracking-[-0.04em] text-text-primary">
              {monthLabel(data.billingMonth)} 수강료
            </h1>

            <Card className="mt-5 p-6 text-center">
              <p className="text-sm text-text-secondary">{data.studentName} 학생</p>
              <p className="mt-1 text-3xl font-bold text-text-primary">{data.amount.toLocaleString("ko-KR")}원</p>
              {data.dueDate ? <p className="mt-1 text-xs text-text-secondary">납부기한 {dateLabel(data.dueDate)}</p> : null}
            </Card>

            {data.status === "PAID" ? (
              <Card className="mt-3 flex items-center gap-3 bg-emerald-50 p-5">
                <CircleCheck className="shrink-0 text-secondary" />
                <div>
                  <p className="text-sm font-semibold text-secondary">납부 완료</p>
                  <p className="text-xs text-text-secondary">
                    {data.paidAt ? `${dateLabel(data.paidAt)} ` : ""}학원에서 입금을 확인했습니다. 감사합니다.
                  </p>
                </div>
              </Card>
            ) : (
              <>
                <Card className="mt-3 p-5">
                  <div className="flex items-center gap-2">
                    <Landmark size={16} className="text-primary" />
                    <p className="text-sm font-semibold text-text-primary">입금 계좌</p>
                  </div>
                  {data.academy.bankAccount ? (
                    <div className="mt-3 flex items-center justify-between gap-3 rounded-[16px] bg-slate-50 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-xs text-text-secondary">{data.academy.bankName}</p>
                        <p className="select-all text-base font-bold tracking-wide text-text-primary">{data.academy.bankAccount}</p>
                        <p className="text-xs text-text-secondary">예금주 {data.academy.bankHolder}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0 gap-1"
                        onClick={() => copyAccount(`${data.academy.bankName} ${data.academy.bankAccount}`)}
                      >
                        {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "복사됨" : "복사"}
                      </Button>
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-text-secondary">계좌 정보가 아직 없습니다. 학원에 문의해 주세요.</p>
                  )}
                  <p className="mt-2 text-[11px] text-text-secondary">입금자명은 학부모 또는 학생 이름으로 해 주세요.</p>
                </Card>

                {data.status === "REPORTED" ? (
                  <Card className="mt-3 bg-amber-50 p-5">
                    <p className="text-sm font-semibold text-accent">입금 알림을 보냈어요</p>
                    <p className="mt-1 text-xs text-text-secondary">
                      입금자 {data.depositorName} · 학원에서 확인하면 &lsquo;납부 완료&rsquo;로 바뀝니다.
                    </p>
                  </Card>
                ) : (
                  <Card className="mt-3 space-y-2.5 p-5">
                    <p className="text-sm font-semibold text-text-primary">입금하셨나요?</p>
                    <input
                      className="w-full rounded-[14px] border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary"
                      placeholder="입금자명"
                      value={depositor}
                      maxLength={30}
                      onChange={(e) => setDepositor(e.target.value)}
                    />
                    <Button className="w-full" disabled={!depositor.trim() || report.isPending} onClick={() => report.mutate()}>
                      {report.isPending ? "보내는 중..." : "입금했어요"}
                    </Button>
                    {report.error instanceof Error ? <p className="text-xs text-rose-500">{report.error.message}</p> : null}
                  </Card>
                )}
              </>
            )}

            {data.academy.phone ? (
              <a
                href={`tel:${data.academy.phone}`}
                className="mt-4 flex items-center justify-center gap-1.5 text-xs text-text-secondary"
              >
                <Phone size={12} /> 학원 문의 {data.academy.phone}
              </a>
            ) : null}
            <p className="mt-6 text-center text-[10px] text-slate-400">에듀픽으로 발송된 안내입니다.</p>
          </>
        ) : null}
      </main>
    </div>
  );
}
