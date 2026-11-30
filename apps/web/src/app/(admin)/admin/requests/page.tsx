"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Inbox } from "lucide-react";
import { AdminTitle } from "@/components/admin/AdminShell";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Notice, SegmentedTabs, Sheet } from "@/components/ui/Feedback";
import { Field, Textarea } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { ago, dateTime, errorText, phone, SUPPORT_CATEGORY_LABEL, SUPPORT_STATUS_LABEL, SUPPORT_STATUS_TONE, type SupportCategory, type SupportStatus } from "@/lib/admin";

interface RequestRow {
  id: string;
  category: SupportCategory;
  content: string;
  status: SupportStatus;
  reply: string | null;
  repliedAt: string | null;
  adminNote: string | null;
  handledBy: string | null;
  doneAt: string | null;
  createdAt: string;
  academy: { id: string; name: string };
  user: { name: string | null; email: string | null; phone: string | null };
}

type Filter = "OPEN" | "DONE" | "ALL";

export default function AdminRequestsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <Requests />
    </Suspense>
  );
}

/** 학원이 보낸 요청: 오래된 것부터 처리. 답변은 학원 화면에 보이고, 내부 메모는 운영자끼리만 */
function Requests() {
  const router = useRouter();
  const search = useSearchParams();
  const openId = search.get("id");
  const [filter, setFilter] = useState<Filter>("OPEN");
  const list = useQuery({ queryKey: ["admin-requests", filter], queryFn: () => api.get<RequestRow[]>("/admin/requests", { status: filter === "OPEN" ? undefined : filter }) });
  // 링크로 바로 연 요청이 지금 목록에 없을 수 있어 전체에서 찾는다
  const all = useQuery({ queryKey: ["admin-requests", "ALL"], queryFn: () => api.get<RequestRow[]>("/admin/requests", { status: "ALL" }), enabled: Boolean(openId) });
  const selected = openId ? (list.data?.find((row) => row.id === openId) ?? all.data?.find((row) => row.id === openId) ?? null) : null;
  const open = (id: string | null) => router.replace(id ? `/admin/requests?id=${id}` : "/admin/requests", { scroll: false });

  return (
    <>
      <AdminTitle title="요청" description="학원이 강사 화면의 ‘운영팀에 요청하기’로 보낸 글이에요. 답변은 학원 화면에 그대로 보여요." />
      <div className="mt-4 max-w-md">
        <SegmentedTabs
          ariaLabel="요청 상태"
          value={filter}
          onChange={setFilter}
          items={[
            { value: "OPEN", label: "처리할 요청" },
            { value: "DONE", label: "완료" },
            { value: "ALL", label: "전체" },
          ]}
        />
      </div>
      {list.error ? (
        <Notice tone="danger" className="mt-4">
          {errorText(list.error)}
        </Notice>
      ) : null}
      {list.isLoading ? <Skeleton className="mt-4 h-64" /> : null}
      {list.data && list.data.length === 0 ? (
        <EmptyState className="mt-6" icon={<Inbox size={22} />} title={filter === "OPEN" ? "처리할 요청이 없어요" : "요청이 없어요"} />
      ) : null}
      {list.data && list.data.length > 0 ? (
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          {list.data.map((row) => (
            <li key={row.id}>
              <button type="button" onClick={() => open(row.id)} className="block w-full px-4 py-3 text-left hover:bg-surface-muted">
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  <StatusBadge tone={SUPPORT_STATUS_TONE[row.status]}>{SUPPORT_STATUS_LABEL[row.status]}</StatusBadge>
                  <span className="font-semibold text-text-primary">{row.academy.name}</span>
                  <span className="text-text-secondary">{SUPPORT_CATEGORY_LABEL[row.category]}</span>
                  <span className="ml-auto text-xs text-text-tertiary">
                    {row.user.name ?? "-"} · {ago(row.createdAt)}
                  </span>
                </span>
                <span className="mt-1 line-clamp-2 block whitespace-pre-line text-sm text-text-primary">{row.content}</span>
                {row.reply ? <span className="mt-1 block truncate text-xs text-text-tertiary">답변함 · {row.reply}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {selected ? <RequestSheet key={selected.id} request={selected} onClose={() => open(null)} /> : null}
    </>
  );
}

function RequestSheet({ request, onClose }: { request: RequestRow; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [reply, setReply] = useState(request.reply ?? "");
  const [note, setNote] = useState(request.adminNote ?? "");
  const save = useMutation({
    mutationFn: (status?: SupportStatus) => api.patch(`/admin/requests/${request.id}`, { reply, adminNote: note, status }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-requests"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
      onClose();
    },
  });
  const fixHref = `/admin/academies/${request.academy.id}?request=${request.id}&tab=${request.category === "BILLING" ? "invoices" : request.category === "MESSAGING" ? "messages" : request.category === "DATA_FIX" ? "students" : "info"}`;

  return (
    <Sheet open onClose={onClose} title={`${request.academy.name} · ${SUPPORT_CATEGORY_LABEL[request.category]}`} description={`${request.user.name ?? "-"} · ${request.user.email ?? ""} · ${phone(request.user.phone)} · ${dateTime(request.createdAt)}`}>
      <div className="space-y-3">
        <p className="whitespace-pre-line rounded-xl bg-surface-muted p-3 text-sm leading-6 text-text-primary">{request.content}</p>
        <Link href={fixHref} className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
          <ExternalLink size={14} /> 학원 열어서 고치기(고친 내용이 이 요청과 함께 기록돼요)
        </Link>
        <Field label="학원에 보낼 답변" hint="학원 강사 화면 ‘운영팀 요청’에 보여요. 알림은 가지 않아요.">
          <Textarea rows={4} value={reply} maxLength={2000} onChange={(e) => setReply(e.target.value)} placeholder="예: 김가온 학부모 번호를 010-1234-5678로 고쳤어요. 다음 안내부터 새 번호로 가요." />
        </Field>
        <Field label="내부 메모" optional hint="운영자끼리만 봐요.">
          <Textarea rows={2} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {request.handledBy ? <p className="text-xs text-text-tertiary">처리: {request.handledBy}{request.doneAt ? ` · 완료 ${dateTime(request.doneAt)}` : ""}</p> : null}
        {save.error ? <Notice tone="danger">{errorText(save.error)}</Notice> : null}
        <div className="flex flex-wrap gap-2">
          {request.status !== "DONE" ? (
            <Button className="flex-[1.4]" disabled={save.isPending || !reply.trim()} onClick={() => save.mutate("DONE")}>
              답변하고 완료
            </Button>
          ) : (
            <Button variant="outline" className="flex-1" disabled={save.isPending} onClick={() => save.mutate("IN_PROGRESS")}>
              다시 열기
            </Button>
          )}
          <Button variant="outline" className="flex-1" disabled={save.isPending} onClick={() => save.mutate(request.status === "OPEN" ? "IN_PROGRESS" : undefined)}>
            {request.status === "OPEN" ? "처리 중으로 저장" : "저장"}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
