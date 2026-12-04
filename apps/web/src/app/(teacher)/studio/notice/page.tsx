"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarX2, ChevronRight, RotateCw, Send } from "lucide-react";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { ClassChangeSheet } from "@/components/teacher/ClassChangeSheet";
import { FixPhoneField } from "@/components/teacher/FixPhoneField";
import { KakaoPreview } from "@/components/teacher/KakaoPreview";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmSheet, Notice, Sheet } from "@/components/ui/Feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Section, StickyActionBar } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { canManage, formatPhone, shortDate, type StudioAcademy } from "@/lib/studio";

interface BroadcastItem {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  sentCount: number;
  failedCount: number;
  class: { id: string; name: string } | null;
}

interface BroadcastFailure {
  studentId: string | null;
  name: string | null;
  phone: string;
  phoneChanged: boolean;
  reason: string;
}

/** 공지에서 보내지 못한 사람과 이유, 다시 보내기 */
function FailuresSheet({ academy, broadcast, onClose, onDone }: { academy: StudioAcademy; broadcast: BroadcastItem | null; onClose: () => void; onDone: (text: string) => void }) {
  const queryClient = useQueryClient();
  const [fixed, setFixed] = useState<string | null>(null);
  const failures = useQuery({
    queryKey: ["studio-broadcast-failures", broadcast?.id],
    queryFn: () => api.get<BroadcastFailure[]>(`/studio/broadcasts/${broadcast!.id}/failures`),
    enabled: Boolean(broadcast),
  });
  const retry = useMutation({
    mutationFn: () => api.post<{ sent: number; failed: number }>(`/studio/broadcasts/${broadcast!.id}/retry`, {}),
    onSuccess: (data) => onDone(data.failed ? `${data.sent}명에게 다시 보냈어요 · 이번에도 ${data.failed}명은 보내지 못했어요.` : `${data.sent}명에게 다시 보냈어요.`),
  });
  if (!broadcast) return null;
  const list = failures.data ?? [];
  const isClassChange = /^\[(휴강|장소 변경|시간 변경)\]/.test(broadcast.title);
  return (
    <Sheet open onClose={onClose} title={`보내지 못한 ${broadcast.failedCount}명`} description={`“${broadcast.title}” 공지 · 번호가 틀렸다면 여기서 고친 뒤 다시 보내세요.`}>
      <div className="space-y-4">
        {fixed ? (
          <Notice tone="success" onClose={() => setFixed(null)}>
            {fixed}
          </Notice>
        ) : null}
        <ul className="divide-y divide-line rounded-xl border border-line">
          {list.map((item, index) => (
            <li key={`${item.studentId ?? item.phone}-${index}`} className="px-4 py-3 text-sm">
              <p className="text-[15px] font-semibold text-text-primary">{item.name ? `${item.name} 학부모` : "원생 정보 없음"}</p>
              <div className="mt-0.5 text-text-secondary">
                {item.studentId ? (
                  <FixPhoneField
                    name={`${item.name ?? "원생"} 학부모`}
                    phone={item.phone}
                    save={(phone) => api.post(`/studio/students/${item.studentId}/parent-phone`, { parentPhone: phone })}
                    onSaved={(message) => {
                      setFixed(`${message}. 다시 보내면 새 번호로 가요.`);
                      void queryClient.invalidateQueries({ queryKey: ["studio-broadcast-failures", broadcast.id] });
                      void queryClient.invalidateQueries({ queryKey: ["studio-roster"] });
                    }}
                  />
                ) : (
                  formatPhone(item.phone)
                )}
              </div>
              <p className="mt-0.5 text-danger">실패 이유: {item.reason}</p>
              {item.phoneChanged ? <p className="mt-0.5 text-xs font-medium text-success">번호를 고쳤어요 · 다시 보내면 새 번호로 가요</p> : null}
            </li>
          ))}
        </ul>
        {isClassChange ? (
          <p className="rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-text-secondary">{broadcast.content}</p>
        ) : (
          <KakaoPreview
            code="NOTICE"
            values={{ 학원명: academy.name, 제목: broadcast.title, 내용: broadcast.content }}
            caption="다시 보낼 메시지(처음과 같아요)"
          />
        )}
        {retry.error instanceof Error ? <Notice tone="danger">{retry.error.message}</Notice> : null}
        <Button size="lg" className="w-full" disabled={retry.isPending || list.length === 0} onClick={() => retry.mutate()}>
          <RotateCw size={18} />{" "}
          {retry.isPending ? "보내는 중…" : `${list.map((item) => item.name ?? "원생").join(", ")} 학부모에게 다시 보내기`}
        </Button>
      </div>
    </Sheet>
  );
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
  // 강사는 담당 반에만 보낸다(전체 공지는 학원 관리자·관리자)
  const teacher = !canManage(academy);
  const [classId, setClassId] = useState(teacher ? (academy.classes[0]?.id ?? "") : "");
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<BroadcastResult | null>(null);
  const [failuresOf, setFailuresOf] = useState<BroadcastItem | null>(null);
  const [retryResult, setRetryResult] = useState<string | null>(null);
  // 수업 변경(휴강·장소·시간) 시트. ?change=1&date=YYYY-MM-DD로 바로 열 수 있다(홈·출결에서 들어옴)
  const [changeOpen, setChangeOpen] = useState(false);
  const [changeDate, setChangeDate] = useState<string | undefined>(undefined);
  const [changeResult, setChangeResult] = useState<{ tone: "success" | "warning" | "danger"; text: string } | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("change") === "1") {
      setChangeDate(params.get("date") ?? undefined);
      setChangeOpen(true);
    }
  }, []);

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
      <button
        type="button"
        onClick={() => setChangeOpen(true)}
        className="mt-4 flex min-h-16 w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-left shadow-card hover:bg-surface-muted"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <CalendarX2 size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-text-primary">휴강·수업 변경 알리기</span>
          <span className="block text-sm text-text-secondary">휴강이나 장소·시간이 바뀌면 그날 수업 있는 반 학부모에게 바로 알려요</span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
      </button>
      {changeResult ? (
        <Notice tone={changeResult.tone} className="mt-3" onClose={() => setChangeResult(null)}>
          {changeResult.text}
        </Notice>
      ) : null}
      <ClassChangeSheet
        key={`${changeOpen}-${changeDate ?? ""}`}
        academy={academy}
        open={changeOpen}
        initialDate={changeDate}
        onClose={() => setChangeOpen(false)}
        onDone={(r) => {
          setChangeOpen(false);
          setChangeResult(r);
        }}
      />
      {result ? (
        <Notice tone={result.failed ? "warning" : "success"} className="mt-4" onClose={() => setResult(null)}>
          {result.sent}명에게 보냈어요.
          {result.failed ? ` ${result.failed}명은 보내지 못했어요(보낸 공지 목록에서 다시 보낼 수 있어요).` : ""}
          {result.skippedInvalidPhone ? ` 번호 오류로 ${result.skippedInvalidPhone}명 빠짐.` : ""}
        </Notice>
      ) : null}
      {retryResult ? (
        <Notice tone="success" className="mt-4" onClose={() => setRetryResult(null)}>
          {retryResult}
        </Notice>
      ) : null}
      {send.error instanceof Error ? (
        <Notice tone="danger" className="mt-4">
          {send.error.message}
        </Notice>
      ) : null}

      {/* PC: 왼쪽에 쓰기·미리보기, 오른쪽에 보낸 공지 */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start lg:gap-6">
      <div>
      <Card className="mt-4 space-y-4">
        {teacher && academy.classes.length === 0 ? (
          <Notice tone="warning">담당 반이 아직 없어 공지를 보낼 수 없어요. 학원 관리자에게 반 배정을 부탁해 주세요.</Notice>
        ) : null}
        {academy.classes.length > 0 ? (
          <Field label="받는 사람">
            <Select value={classId} onChange={(e) => setClassId(e.target.value)}>
              {teacher ? null : <option value="">재원생 전체 ({academy.activeStudentCount}명)</option>}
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
        {title.trim() && content.trim() ? (
          <KakaoPreview code="NOTICE" values={{ 학원명: academy.name, 제목: title.trim(), 내용: content.trim() }} caption="학부모가 받을 카카오톡" />
        ) : null}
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

      </div>
      <Section title="보낸 공지" className="lg:mt-4">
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
              </p>
              {item.failedCount ? (
                <button
                  type="button"
                  onClick={() => setFailuresOf(item)}
                  className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-danger-soft px-3 text-sm font-semibold text-danger"
                >
                  보내지 못한 {item.failedCount}명 · 확인하고 다시 보내기
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </Section>
      </div>

      <div className="h-24" aria-hidden="true" />
      <StickyActionBar>
        <Button size="lg" className="w-full" disabled={!canSend} onClick={() => setConfirming(true)}>
          <Send size={18} /> {send.isPending ? "보내는 중…" : "공지 보내기"}
        </Button>
      </StickyActionBar>

      <FailuresSheet
        academy={academy}
        key={failuresOf?.id ?? "none"}
        broadcast={failuresOf}
        onClose={() => setFailuresOf(null)}
        onDone={(text) => {
          setFailuresOf(null);
          setRetryResult(text);
          void queryClient.invalidateQueries({ queryKey });
        }}
      />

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
