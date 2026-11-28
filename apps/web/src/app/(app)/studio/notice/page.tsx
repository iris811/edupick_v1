"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StudioPageShell } from "@/components/studio/StudioPageShell";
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

const inputClass =
  "w-full rounded-[14px] border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary";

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

  const send = useMutation({
    mutationFn: () =>
      api.post<{ sent: number; failed: number; skippedInvalidPhone: number }>(
        `/studio/academies/${academy.id}/broadcasts`,
        { title: title.trim(), content: content.trim(), classId: classId || undefined },
      ),
    onSuccess: () => {
      setTitle("");
      setContent("");
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const target = classId ? academy.classes.find((item) => item.id === classId)?.name ?? "선택한 반" : "재원생 전체";
  const canSend = title.trim() && content.trim() && !send.isPending;

  return (
    <>
      <Card className="mt-4 space-y-2.5 p-5">
        {academy.classes.length > 0 ? (
          <select className={inputClass} value={classId} onChange={(e) => setClassId(e.target.value)}>
            <option value="">재원생 전체 ({academy.activeStudentCount}명)</option>
            {academy.classes.map((item) => (
              <option key={item.id} value={item.id}>{item.name}만</option>
            ))}
          </select>
        ) : null}
        <input className={inputClass} placeholder="제목 (예: 12월 발표회 안내)" maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea
          className={`${inputClass} h-36`}
          placeholder="학부모님께 전할 내용을 입력하세요."
          maxLength={1000}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        {title || content ? (
          <div className="rounded-[16px] bg-[#b2c7da]/40 p-3">
            <p className="mb-1 text-[10px] text-text-secondary">미리보기</p>
            <p className="whitespace-pre-wrap rounded-[12px] bg-white px-3 py-2.5 text-xs leading-5 text-text-primary">
              [{academy.name}] {title}
              {"\n\n"}
              {content}
            </p>
          </div>
        ) : null}
        <p className="text-[11px] text-text-secondary">형제·자매처럼 연락처가 같은 학부모에게는 한 번만 발송됩니다.</p>
        <Button
          className="w-full gap-1.5"
          disabled={!canSend}
          onClick={() => window.confirm(`${target} 학부모에게 공지를 보낼까요?`) && send.mutate()}
        >
          <Send size={14} /> {send.isPending ? "발송 중..." : `${target}에게 발송`}
        </Button>
        {send.data ? (
          <p className="rounded-[14px] bg-emerald-50 px-3 py-2.5 text-xs text-emerald-700">
            {send.data.sent}명에게 발송했습니다.
            {send.data.failed ? ` 실패 ${send.data.failed}건.` : ""}
            {send.data.skippedInvalidPhone ? ` 연락처 오류로 ${send.data.skippedInvalidPhone}명 제외.` : ""}
          </p>
        ) : null}
        {send.error instanceof Error ? (
          <p className="rounded-[14px] bg-rose-50 px-3 py-2.5 text-xs text-rose-500">{send.error.message}</p>
        ) : null}
      </Card>

      <div className="mt-5 flex items-center gap-2">
        <Megaphone size={16} className="text-primary" />
        <h2 className="text-sm font-semibold text-text-primary">보낸 공지</h2>
      </div>
      <div className="mt-2 space-y-2">
        {(history.data ?? []).length === 0 && !history.isLoading ? (
          <Card className="py-8 text-center text-sm text-text-secondary">아직 보낸 공지가 없습니다.</Card>
        ) : null}
        {(history.data ?? []).map((item) => (
          <Card key={item.id} padding="sm" className="px-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-semibold text-text-primary">{item.title}</p>
              <p className="shrink-0 text-[11px] text-text-secondary">{shortDate(item.createdAt)}</p>
            </div>
            <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-text-secondary">{item.content}</p>
            <p className="mt-1.5 text-[11px] text-text-secondary">
              {item.class?.name ?? "전체"} · {item.sentCount}명 발송
              {item.failedCount ? <span className="text-rose-500"> · 실패 {item.failedCount}</span> : null}
            </p>
          </Card>
        ))}
      </div>
    </>
  );
}

export default function StudioNoticePage() {
  return (
    <StudioPageShell title="공지 보내기" description="학부모 휴대폰으로 바로 전달됩니다.">
      {(academy) => <NoticeBoard key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}
