"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LifeBuoy } from "lucide-react";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Feedback";
import { Field, Textarea } from "@/components/ui/Field";
import { FilterChip } from "@/components/ui/FilterChip";
import { EmptyState, Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { dateTime, errorText, SUPPORT_CATEGORY_LABEL, SUPPORT_STATUS_LABEL, SUPPORT_STATUS_TONE, type SupportCategory, type SupportStatus } from "@/lib/admin";
import type { StudioAcademy } from "@/lib/studio";

interface SupportRow {
  id: string;
  category: SupportCategory;
  content: string;
  status: SupportStatus;
  reply: string | null;
  repliedAt: string | null;
  createdAt: string;
  user: { name: string | null };
}

const CATEGORIES: SupportCategory[] = ["DATA_FIX", "BILLING", "MESSAGING", "SHUTTLE", "ACCOUNT", "OTHER"];
const PLACEHOLDER: Record<SupportCategory, string> = {
  DATA_FIX: "예: 퇴원 처리한 김가온을 되돌리고 싶어요. / 원생을 잘못 지웠어요.",
  BILLING: "예: 12월 박서준 청구서가 두 번 만들어졌어요.",
  MESSAGING: "예: 이나래 학부모가 납부 안내 문자를 못 받았대요.",
  SHUTTLE: "예: 운행 화면 PIN을 잊어버렸어요.",
  ACCOUNT: "예: 학원 관리자를 다른 선생님에게 넘기고 싶어요.",
  PLAN: "예: 차량 알림을 쓰고 싶어요. 요금을 알려 주세요.",
  OTHER: "궁금한 점이나 바라는 점을 적어 주세요.",
};

function Support({ academy }: { academy: StudioAcademy }) {
  const queryClient = useQueryClient();
  const queryKey = ["support-requests", academy.id];
  const list = useQuery({ queryKey, queryFn: () => api.get<SupportRow[]>(`/studio/academies/${academy.id}/support-requests`) });
  const [category, setCategory] = useState<SupportCategory>("DATA_FIX");
  const [content, setContent] = useState("");
  const [sent, setSent] = useState(false);
  const send = useMutation({
    mutationFn: () => api.post(`/studio/academies/${academy.id}/support-requests`, { category, content }),
    onSuccess: () => {
      setContent("");
      setSent(true);
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  return (
    <>
      <Section title="요청 보내기">
        <div className="space-y-3 rounded-2xl bg-surface p-4 shadow-card">
          <div className="flex flex-wrap gap-1.5" aria-label="요청 종류">
            {CATEGORIES.map((item) => (
              <FilterChip key={item} selected={category === item} onClick={() => setCategory(item)}>
                {SUPPORT_CATEGORY_LABEL[item]}
              </FilterChip>
            ))}
          </div>
          <Field label="내용" hint="원생 이름, 날짜처럼 찾기 쉬운 정보를 함께 적어 주세요. 학부모 번호 전체는 적지 않아도 돼요.">
            <Textarea rows={5} value={content} maxLength={2000} placeholder={PLACEHOLDER[category]} onChange={(e) => { setContent(e.target.value); setSent(false); }} />
          </Field>
          {send.error ? <Notice tone="danger">{errorText(send.error)}</Notice> : null}
          {sent ? <Notice tone="success">보냈어요. 운영팀이 확인하고 이 화면에 답을 남겨 드려요.</Notice> : null}
          <Button size="lg" className="w-full" disabled={content.trim().length < 5 || send.isPending} onClick={() => send.mutate()}>
            {send.isPending ? "보내는 중…" : "운영팀에 보내기"}
          </Button>
        </div>
      </Section>

      <Section title="보낸 요청">
        {list.isLoading ? <Skeleton className="h-32" /> : null}
        {list.error ? <Notice tone="danger">{errorText(list.error)}</Notice> : null}
        {list.data && list.data.length === 0 ? <EmptyState icon={<LifeBuoy size={22} />} title="보낸 요청이 없어요" description="학원 선생님들이 보낸 요청과 답변이 여기에 모여요." /> : null}
        {list.data && list.data.length > 0 ? (
          <ul className="space-y-2">
            {list.data.map((row) => (
              <li key={row.id} className="rounded-2xl bg-surface px-4 py-3 shadow-card">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <StatusBadge tone={SUPPORT_STATUS_TONE[row.status]}>{SUPPORT_STATUS_LABEL[row.status]}</StatusBadge>
                  <span className="text-text-secondary">{SUPPORT_CATEGORY_LABEL[row.category]}</span>
                  <span className="ml-auto text-xs text-text-tertiary">
                    {row.user.name ?? ""} · {dateTime(row.createdAt)}
                  </span>
                </p>
                <p className="mt-1.5 whitespace-pre-line text-[15px] leading-6 text-text-primary">{row.content}</p>
                {row.reply ? (
                  <div className="mt-2 rounded-xl bg-primary-soft px-3 py-2">
                    <p className="text-xs font-semibold text-primary">운영팀 답변 · {dateTime(row.repliedAt)}</p>
                    <p className="mt-0.5 whitespace-pre-line text-sm leading-6 text-text-primary">{row.reply}</p>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </Section>
    </>
  );
}

export default function StudioSupportPage() {
  return (
    <StudioPageShell title="운영팀에 요청하기" description="직접 고치기 어려운 데이터 수정이나 궁금한 점을 남겨 주세요." backHref="/studio">
      {(academy) => <Support key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}
