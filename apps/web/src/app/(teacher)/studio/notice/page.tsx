"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmSheet, Notice } from "@/components/ui/Feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Section, StickyActionBar } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { shortDate, type StudioAcademy } from "@/lib/studio";

interface BroadcastItem {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  sentCount: number;
  failedCount: number;
  class: { id: string; name: string } | null;
}

interface BroadcastResult {
  sent: number;
  failed: number;
  skippedInvalidPhone: number;
}

function NoticeBoard({ academy }: { academy: StudioAcademy }) {
  const queryClient = useQueryClient();
  const queryKey = ["studio-broadcasts", academy.id];
  const history = useQuery({
    queryKey,
    queryFn: () => api.get<BroadcastItem[]>(`/studio/academies/${academy.id}/broadcasts`),
  });

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [classId, setClassId] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<BroadcastResult | null>(null);

  const send = useMutation({
    mutationFn: () =>
      api.post<BroadcastResult>(`/studio/academies/${academy.id}/broadcasts`, {
        title: title.trim(),
        content: content.trim(),
        classId: classId || undefined,
      }),
    onSuccess: (data) => {
      setResult(data);
      setTitle("");
      setContent("");
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: () => setConfirming(false),
  });

  const target = classId ? `${academy.classes.find((item) => item.id === classId)?.name ?? "선택한 반"} 학부모` : "재원생 학부모 모두";
  const canSend = Boolean(title.trim() && content.trim()) && !send.isPending;

  return (
    <>
      {result ? (
        <Notice tone={result.failed ? "warning" : "success"} className="mt-4" onClose={() => setResult(null)}>
          {result.sent}명에게 보냈어요.
          {result.failed ? ` 실패 ${result.failed}건.` : ""}
          {result.skippedInvalidPhone ? ` 번호 오류로 ${result.skippedInvalidPhone}명 빠짐.` : ""}
        </Notice>
      ) : null}
      {send.error instanceof Error ? (
        <Notice tone="danger" className="mt-4">
          {send.error.message}
        </Notice>
      ) : null}

      <Card className="mt-4 space-y-4">
        {academy.classes.length > 0 ? (
          <Field label="받는 사람">
            <Select value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">재원생 전체 ({academy.activeStudentCount}명)</option>
              {academy.classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}만
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="제목">
          <Input placeholder="예: 12월 발표회 안내" maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="내용" hint={`${content.length}/1000 · 형제·자매처럼 번호가 같은 학부모에게는 한 번만 가요.`}>
          <Textarea className="min-h-40" placeholder="학부모님께 전할 내용을 적어 주세요." maxLength={1000} value={content} onChange={(e) => setContent(e.target.value)} />
        </Field>
      </Card>

      {title || content ? (
        <Section title="이렇게 보여요">
          <div className="rounded-2xl bg-kakao-chat p-4">
            <p className="whitespace-pre-wrap rounded-xl bg-surface px-4 py-3 text-sm leading-6 text-text-primary">
              <span className="font-semibold">
                [{academy.name}] {title}
              </span>
              {"\n\n"}
              {content}
            </p>
          </div>
        </Section>
      ) : null}

      <Section title="보낸 공지">
        {(history.data ?? []).length === 0 && !history.isLoading ? (
          <p className="rounded-2xl bg-surface px-4 py-8 text-center text-sm text-text-tertiary shadow-card">아직 보낸 공지가 없어요.</p>
        ) : null}
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          {(history.data ?? []).map((item) => (
            <li key={item.id} className="px-4 py-3.5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[15px] font-semibold text-text-primary">{item.title}</p>
                <p className="shrink-0 text-xs text-text-tertiary">{shortDate(item.createdAt)}</p>
              </div>
              <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-sm text-text-secondary">{item.content}</p>
              <p className="mt-1.5 text-xs text-text-tertiary">
                {item.class?.name ?? "전체"} · {item.sentCount}명
                {item.failedCount ? <span className="text-danger"> · 실패 {item.failedCount}</span> : null}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <div className="h-24" aria-hidden="true" />
      <StickyActionBar>
        <Button size="lg" className="w-full" disabled={!canSend} onClick={() => setConfirming(true)}>
          <Send size={18} /> {send.isPending ? "보내는 중…" : "공지 보내기"}
        </Button>
      </StickyActionBar>

      <ConfirmSheet
        open={confirming}
        title={`${target}에게 공지를 보낼까요?`}
        description={`“${title.trim()}” 공지가 학부모 휴대폰으로 바로 나가요.`}
        confirmLabel="보내기"
        busy={send.isPending}
        onClose={() => setConfirming(false)}
        onConfirm={() => send.mutate()}
      />
    </>
  );
}

export default function StudioNoticePage() {
  return (
    <StudioPageShell title="공지" description="학부모 휴대폰으로 바로 전달돼요.">
      {(academy) => <NoticeBoard key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}
