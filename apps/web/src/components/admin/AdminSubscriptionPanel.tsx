"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { type AdminPlatformInvoice, PlatformInvoiceRow } from "@/components/admin/PlatformInvoiceRow";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Notice, Sheet } from "@/components/ui/Feedback";
import { Field, Input, Select } from "@/components/ui/Field";
import { Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { dateOnly, errorText, won } from "@/lib/admin";
import { kstDay, SUBSCRIPTION_STATUS_LABEL, type SubscriptionStatus } from "@/lib/subscription";

interface AdminSubscription {
  subscription: {
    id: string;
    status: SubscriptionStatus;
    trialEndsAt: string;
    periodStart: string | null;
    periodEnd: string | null;
    customPrice: number | null;
    canceledAt: string | null;
  } | null;
  nextCharge: { date: string; supply: number; vat: number; total: number } | null;
  invoices: AdminPlatformInvoice[];
}

const kstInput = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });

/** 운영자 학원 상세 ‘이용료’: 구독 상태, 다음 청구, 파일럿 가격·체험 기간·해지, 청구서 */
export function AdminSubscriptionPanel({ academyId, isDemo, onDone }: { academyId: string; isDemo: boolean; onDone: (text: string) => void }) {
  const query = useQuery({ queryKey: ["admin-subscription", academyId], queryFn: () => api.get<AdminSubscription>(`/admin/academies/${academyId}/subscription`), enabled: !isDemo });
  const [editing, setEditing] = useState(false);
  if (isDemo) return null;
  if (query.isLoading) return <Skeleton className="mt-4 h-32" />;
  if (query.error) return <Notice tone="danger" className="mt-4">{errorText(query.error)}</Notice>;
  const data = query.data!;
  const sub = data.subscription!;
  const changed = (text: string) => {
    onDone(text);
    void query.refetch();
  };
  return (
    <Section
      title="이용료"
      action={
        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
          <Pencil size={14} /> 고치기
        </Button>
      }
    >
      <div className="rounded-2xl bg-surface px-4 py-3 shadow-card">
        <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-text-primary">
          <StatusBadge tone={sub.status === "PAST_DUE" ? "danger" : sub.status === "TRIAL" ? "info" : sub.status === "CANCELED" ? "neutral" : "success"}>{SUBSCRIPTION_STATUS_LABEL[sub.status]}</StatusBadge>
          {sub.status === "TRIAL" ? `체험 끝 ${kstDay(sub.trialEndsAt)}(이날 첫 청구)` : sub.periodStart && sub.periodEnd ? `이번 기간 ${dateOnly(sub.periodStart)} ~ ${dateOnly(new Date(new Date(sub.periodEnd).getTime() - 1).toISOString())}` : ""}
        </p>
        <p className="mt-1 text-sm text-text-secondary">
          {data.nextCharge ? `다음 청구 ${kstDay(data.nextCharge.date)} · ${data.nextCharge.total ? won(data.nextCharge.total) : "무료(청구서 안 만듦)"}` : "해지되어 청구하지 않음"}
          {sub.customPrice !== null ? ` · 학원 가격(공급가) ${won(sub.customPrice)}` : " · 요금표 가격"}
        </p>
      </div>
      {data.invoices.length ? (
        <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          {data.invoices.map((invoice) => (
            <PlatformInvoiceRow key={invoice.id} invoice={invoice} showAcademy={false} onChanged={changed} />
          ))}
        </ul>
      ) : null}
      {editing ? <EditSheet academyId={academyId} data={data} onClose={() => setEditing(false)} onDone={(text) => { setEditing(false); changed(text); }} /> : null}
    </Section>
  );
}

function EditSheet({ academyId, data, onClose, onDone }: { academyId: string; data: AdminSubscription; onClose: () => void; onDone: (text: string) => void }) {
  const sub = data.subscription!;
  const [priceMode, setPriceMode] = useState<"table" | "custom">(sub.customPrice === null ? "table" : "custom");
  const [price, setPrice] = useState(sub.customPrice === null ? "" : String(sub.customPrice));
  const [trialEndsAt, setTrialEndsAt] = useState(kstInput(sub.trialEndsAt));
  const [canceled, setCanceled] = useState(Boolean(sub.canceledAt));
  const [reason, setReason] = useState("");
  const inTrial = !sub.periodStart;
  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { reason };
      const customPrice = priceMode === "table" ? null : Number(price.replace(/\D/g, "") || 0);
      if (customPrice !== sub.customPrice) body.customPrice = customPrice;
      if (inTrial && trialEndsAt !== kstInput(sub.trialEndsAt)) body.trialEndsAt = trialEndsAt;
      if (canceled !== Boolean(sub.canceledAt)) body.canceled = canceled;
      return api.patch(`/admin/academies/${academyId}/subscription`, body);
    },
    onSuccess: () => onDone("이용료 설정을 고쳤어요."),
  });
  return (
    <Sheet open onClose={onClose} title="이용료 고치기" description="바꾼 가격은 다음 청구서부터 적용돼요. 이미 만든 청구서는 그대로예요(필요하면 면제).">
      <div className="space-y-3">
        <Field label="가격">
          <Select value={priceMode} onChange={(e) => setPriceMode(e.target.value as "table" | "custom")}>
            <option value="table">요금표대로</option>
            <option value="custom">학원 가격(파일럿 등)</option>
          </Select>
        </Field>
        {priceMode === "custom" ? (
          <Field label="월 공급가(원, 부가세 별도)" hint="0이면 무료: 청구서를 만들지 않아요.">
            <Input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} placeholder="예: 0, 19000" />
          </Field>
        ) : null}
        <Field label="체험 끝나는 날(첫 청구일)" hint={inTrial ? "체험 중에만 바꿀 수 있어요." : "이미 첫 청구를 해서 바꿀 수 없어요."}>
          <Input type="date" value={trialEndsAt} disabled={!inTrial} onChange={(e) => setTrialEndsAt(e.target.value)} />
        </Field>
        <Field label="해지">
          <Select value={canceled ? "yes" : "no"} onChange={(e) => setCanceled(e.target.value === "yes")}>
            <option value="no">이용 중(청구함)</option>
            <option value="yes">해지(다음 기간부터 청구 안 함)</option>
          </Select>
        </Field>
        <Field label="이유(작업 기록에 남음)">
          <Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="예: 파일럿 3개월 무료, 원장 해지 요청" />
        </Field>
        {save.error ? <Notice tone="danger">{errorText(save.error)}</Notice> : null}
        <Button size="lg" className="w-full" disabled={reason.trim().length < 2 || save.isPending || (priceMode === "custom" && price === "")} onClick={() => save.mutate()}>
          {save.isPending ? "저장 중…" : "저장"}
        </Button>
      </div>
    </Sheet>
  );
}
