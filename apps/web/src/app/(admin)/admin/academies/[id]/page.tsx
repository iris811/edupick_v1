"use client";

import Link from "next/link";
import { Suspense, use, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Pencil, Search } from "lucide-react";
import { AdminTitle } from "@/components/admin/AdminShell";
import { AuditList, FIELD_LABEL, type AuditRow } from "@/components/admin/AuditList";
import { StatusBadge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { Notice, Sheet } from "@/components/ui/Feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { FilterChip } from "@/components/ui/FilterChip";
import { EmptyState, Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { AdminSubscriptionPanel } from "@/components/admin/AdminSubscriptionPanel";
import { type AcademyPlan, PLANS, planAllows, planLabel, requiredPlan } from "@/lib/plans";
import {
  INVOICE_STATUS_LABEL,
  MESSAGE_KIND_LABEL,
  ROLE_LABEL,
  STUDENT_STATUS_LABEL,
  SUPPORT_CATEGORY_LABEL,
  SUPPORT_STATUS_LABEL,
  SUPPORT_STATUS_TONE,
  type SupportCategory,
  type SupportStatus,
  dateOnly,
  dateTime,
  errorText,
  phone,
  won,
} from "@/lib/admin";
import { currentMonth, monthLabel, shiftMonth } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { formatPhoneInput } from "@/lib/phone";

interface Detail {
  billingMonth: string;
  academy: {
    id: string;
    name: string;
    address: string;
    phone: string | null;
    categories: string[];
    status: "ACTIVE" | "INACTIVE";
    isDemo: boolean;
    verifiedAt: string | null;
    verifiedBy: string | null;
    bizNo: string | null;
    bizStatus: string | null;
    ownerTitle: string | null;
    onboardingStep: number | null;
    bankName: string | null;
    bankAccount: string | null;
    bankHolder: string | null;
    payDayMode: string;
    autoRemindEnabled: boolean;
    joinEnabled: boolean;
    plan: AcademyPlan;
    createdAt: string;
    owner: { id: string; name: string | null; email: string | null; phone: string | null; createdAt: string };
    members: Array<{ role: string; title: string | null; createdAt: string; user: { id: string; name: string | null; email: string | null; phone: string | null } }>;
  };
  students: Array<{
    id: string;
    name: string;
    parentName: string | null;
    parentPhone: string;
    monthlyFee: number | null;
    status: "ACTIVE" | "PAUSED" | "LEFT";
    startDate: string | null;
    payDay: number | null;
    memo: string | null;
    className: string | null;
    updatedAt: string;
  }>;
  invoices: Array<{
    id: string;
    studentName: string;
    title: string | null;
    amount: number;
    status: string;
    dueDate: string | null;
    sentAt: string | null;
    remindCount: number;
    reportedAt: string | null;
    depositorName: string | null;
    paidAt: string | null;
    lastSendError: string | null;
  }>;
  messages: Array<{ id: string; kind: string; channel: string; status: "SENT" | "FAILED"; recipientPhone: string; text: string; error: string | null; friendlyError: string | null; createdAt: string; studentName: string | null }>;
  requests: Array<{ id: string; category: SupportCategory; content: string; status: SupportStatus; reply: string | null; createdAt: string; userName: string | null }>;
  audit: AuditRow[];
  counts: { vehicles: number; routes: number; waitlist: number };
}


const TABS = [
  { value: "info", label: "학원 정보" },
  { value: "students", label: "원생" },
  { value: "invoices", label: "청구" },
  { value: "messages", label: "발송 기록" },
  { value: "requests", label: "요청" },
  { value: "audit", label: "수정 기록" },
] as const;
type Tab = (typeof TABS)[number]["value"];

export default function AdminAcademyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <AcademyDetail id={id} />
    </Suspense>
  );
}

function AcademyDetail({ id }: { id: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const tab = (TABS.some((item) => item.value === search.get("tab")) ? search.get("tab") : "info") as Tab;
  const requestId = search.get("request") ?? undefined;
  const [month, setMonth] = useState(currentMonth());
  const queryKey = ["admin-academy", id, month];
  const detail = useQuery({ queryKey, queryFn: () => api.get<Detail>(`/admin/academies/${id}`, { month }), staleTime: 30_000 });
  const [editAcademy, setEditAcademy] = useState(false);
  const [editStudent, setEditStudent] = useState<Detail["students"][number] | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const setTab = (value: Tab) => {
    const next = new URLSearchParams(search.toString());
    next.set("tab", value);
    router.replace(`/admin/academies/${id}?${next.toString()}`, { scroll: false });
  };

  if (detail.isLoading) return <Skeleton className="h-64" />;
  if (detail.error) return <Notice tone="danger">{errorText(detail.error)}</Notice>;
  const data = detail.data!;
  const a = data.academy;
  const openRequests = data.requests.filter((request) => request.status !== "DONE");

  return (
    <>
      <Link href="/admin/academies" className="mb-2 inline-flex items-center text-sm text-text-secondary hover:text-text-primary">
        <ChevronLeft size={16} /> 학원 목록
      </Link>
      <AdminTitle
        title={a.name}
        description={`${a.categories.join("·") || "종목 없음"} · ${a.address} · 가입 ${dateOnly(a.createdAt)}`}
        action={
          <span className="flex flex-wrap gap-1">
            {a.status === "INACTIVE" ? <StatusBadge>중지</StatusBadge> : <StatusBadge tone="success">사용 중</StatusBadge>}
            {a.isDemo ? <StatusBadge tone="info">체험 학원</StatusBadge> : a.verifiedAt ? <StatusBadge tone="success">확인됨</StatusBadge> : <StatusBadge tone="warning">새 학원 · 확인 전</StatusBadge>}
            {openRequests.length ? <StatusBadge tone="warning">처리할 요청 {openRequests.length}</StatusBadge> : null}
          </span>
        }
      />
      {requestId ? (
        <Notice tone="info" className="mt-3">
          요청을 처리하는 중이에요. 여기서 고친 내용은 그 요청과 함께 기록되고, 요청은 ‘처리 중’이 돼요.{" "}
          <Link href={`/admin/requests?id=${requestId}`} className="font-semibold underline">
            요청으로 돌아가기
          </Link>
        </Notice>
      ) : null}
      {done ? (
        <Notice tone="success" className="mt-3" onClose={() => setDone(null)}>
          {done}
        </Notice>
      ) : null}

      <VerifyPanel academy={a} onChanged={() => void detail.refetch()} />

      <div role="tablist" aria-label="학원 상세" className="mt-4 flex gap-1 overflow-x-auto rounded-xl bg-[#e8ebee] p-1">
        {TABS.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={tab === item.value}
            onClick={() => setTab(item.value)}
            className={cn("h-10 shrink-0 rounded-lg px-3 text-sm font-semibold", tab === item.value ? "bg-surface text-text-primary shadow-card" : "text-text-secondary")}
          >
            {item.label}
            {item.value === "students" ? <span className="ml-1 tabular-nums text-text-tertiary">{data.students.filter((s) => s.status === "ACTIVE").length}</span> : null}
            {item.value === "requests" && openRequests.length ? <span className="ml-1 tabular-nums text-warning">{openRequests.length}</span> : null}
          </button>
        ))}
      </div>

      {tab === "info" ? (
        <>
          <InfoTab data={data} onEdit={() => setEditAcademy(true)} />
          <AdminSubscriptionPanel academyId={a.id} isDemo={a.isDemo} onDone={setDone} />
        </>
      ) : null}
      {tab === "students" ? <StudentsTab students={data.students} onEdit={setEditStudent} /> : null}
      {tab === "invoices" ? <InvoicesTab data={data} month={month} setMonth={setMonth} /> : null}
      {tab === "messages" ? <MessagesTab messages={data.messages} /> : null}
      {tab === "requests" ? <RequestsTab requests={data.requests} /> : null}
      {tab === "audit" ? <AuditList rows={data.audit} empty="이 학원에서 운영자가 고친 기록이 없어요." /> : null}

      {editAcademy ? (
        <AcademyEditSheet
          academy={a}
          requestId={requestId}
          onClose={() => setEditAcademy(false)}
          onDone={(text) => {
            setEditAcademy(false);
            setDone(text);
            void detail.refetch();
          }}
        />
      ) : null}
      {editStudent ? (
        <StudentEditSheet
          student={editStudent}
          requestId={requestId}
          onClose={() => setEditStudent(null)}
          onDone={(text) => {
            setEditStudent(null);
            setDone(text);
            void detail.refetch();
          }}
        />
      ) : null}
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-2 text-sm">
      <dt className="w-28 shrink-0 text-text-secondary">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-text-primary">{children}</dd>
    </div>
  );
}

const BIZ_LABEL: Record<string, string> = { "01": "계속사업자", "02": "휴업", "03": "폐업", NONE: "국세청에 없는 번호" };

/** 새 학원 확인(하루 50건 발송 상한 해제) / 확인 취소. 이유는 작업 기록에 남는다 */
function VerifyPanel({ academy, onChanged }: { academy: Detail["academy"]; onChanged: () => void }) {
  const [reason, setReason] = useState("");
  const verify = useMutation({
    mutationFn: (verified: boolean) => api.patch(`/admin/academies/${academy.id}/verify`, { verified, reason }),
    onSuccess: () => {
      setReason("");
      onChanged();
    },
  });
  if (academy.isDemo) return null;
  return (
    <div className={`mt-4 rounded-2xl px-4 py-3 ${academy.verifiedAt ? "bg-surface shadow-card" : "bg-warning-soft"}`}>
      <p className="text-[15px] font-semibold text-text-primary">
        {academy.verifiedAt ? `확인된 학원 · ${dateTime(academy.verifiedAt)} (${academy.verifiedBy ?? ""})` : "새 학원 · 운영팀 확인 전(학부모 발송 하루 50건까지)"}
      </p>
      <p className="mt-1 text-sm text-text-secondary">
        사업자등록번호 {academy.bizNo ? `${academy.bizNo.slice(0, 3)}-${academy.bizNo.slice(3, 5)}-${academy.bizNo.slice(5)}` : "없음"}
        {academy.bizNo ? ` · 국세청 ${academy.bizStatus ? (BIZ_LABEL[academy.bizStatus] ?? academy.bizStatus) : "조회 안 함(키 없음)"}` : ""} · 등록한 사람 직함 {academy.ownerTitle ?? "–"}
        {academy.onboardingStep ? ` · 처음 설정 ${academy.onboardingStep - 1}/5` : ""}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Input className="h-10 min-w-0 flex-1 basis-56 text-sm" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder={academy.verifiedAt ? "확인 취소 이유" : "확인 이유(예: 원장 통화, 사업자 확인)"} aria-label="확인 이유" />
        <Button size="sm" variant={academy.verifiedAt ? "outline" : "primary"} disabled={reason.trim().length < 2 || verify.isPending} onClick={() => verify.mutate(!academy.verifiedAt)}>
          {academy.verifiedAt ? "확인 취소" : "확인하기"}
        </Button>
      </div>
      {verify.error ? <Notice tone="danger" className="mt-2">{errorText(verify.error)}</Notice> : null}
    </div>
  );
}

function InfoTab({ data, onEdit }: { data: Detail; onEdit: () => void }) {
  const a = data.academy;
  return (
    <div className="grid gap-x-6 lg:grid-cols-2">
      <Section
        title="기본 정보"
        action={
          <Button size="sm" variant="outline" onClick={onEdit}>
            <Pencil size={14} /> 고치기
          </Button>
        }
      >
        <dl className="divide-y divide-line rounded-2xl bg-surface px-4 py-1 shadow-card">
          <Row label="학원 이름">{a.name}</Row>
          <Row label="학원 전화">{a.phone ? phone(a.phone) : "–"}</Row>
          <Row label="주소">{a.address}</Row>
          <Row label="입금 계좌">{a.bankAccount ? `${a.bankName ?? ""} ${a.bankAccount} (${a.bankHolder ?? "예금주 없음"})` : "등록 안 함"}</Row>
          <Row label="상태">{a.status === "ACTIVE" ? "사용 중" : "중지"}{a.isDemo ? " · 체험 학원(문자 안 나감)" : ""}</Row>
          <Row label="요금제">{planLabel(a.plan)}</Row>
        </dl>
      </Section>
      <Section title="설정">
        <dl className="divide-y divide-line rounded-2xl bg-surface px-4 py-1 shadow-card">
          <Row label="납부일 방식">{a.payDayMode === "FIXED" ? "모두 같은 날" : "원생마다 수업 시작일"}</Row>
          <Row label="자동 다시 안내">{a.autoRemindEnabled ? "켬" : "끔"}</Row>
          <Row label="대기 신청 링크">{a.joinEnabled ? "켬" : "끔"}</Row>
          <Row label="차량">
            {planAllows(a, "SHUTTLE") ? `차량 ${data.counts.vehicles}대 · 노선 ${data.counts.routes}개` : `${planLabel(requiredPlan("SHUTTLE"))} 요금제가 아니라 꺼져 있음`}
          </Row>
          <Row label="대기자">{data.counts.waitlist}명</Row>
        </dl>
      </Section>
      <Section title="학원 관리자·선생님" className="lg:col-span-2">
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          <PersonRow role={`학원 관리자${a.ownerTitle ? ` · ${a.ownerTitle}` : ""}`} name={a.owner.name} email={a.owner.email} phoneNumber={a.owner.phone} since={a.owner.createdAt} />
          {data.academy.members
            .filter((member) => member.user.id !== a.owner.id)
            .map((member) => (
              <PersonRow key={member.user.id} role={`${ROLE_LABEL[member.role] ?? member.role}${member.title ? ` · ${member.title}` : ""}`} name={member.user.name} email={member.user.email} phoneNumber={member.user.phone} since={member.createdAt} />
            ))}
        </ul>
      </Section>
    </div>
  );
}

function PersonRow({ role, name, email, phoneNumber, since }: { role: string; name: string | null; email: string | null; phoneNumber: string | null; since: string }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm">
      <StatusBadge>{role}</StatusBadge>
      <span className="font-semibold text-text-primary">{name ?? "이름 없음"}</span>
      <span className="text-text-secondary">{email ?? "–"}</span>
      <span className="text-text-secondary">{phone(phoneNumber)}</span>
      <span className="ml-auto text-xs text-text-tertiary">{dateOnly(since)}부터</span>
    </li>
  );
}

function StudentsTab({ students, onEdit }: { students: Detail["students"]; onEdit: (student: Detail["students"][number]) => void }) {
  const [q, setQ] = useState("");
  const [showLeft, setShowLeft] = useState(false);
  const term = q.trim();
  const digits = term.replace(/\D/g, "");
  const rows = students.filter(
    (student) => (showLeft || student.status !== "LEFT") && (!term || student.name.includes(term) || (digits.length >= 3 && student.parentPhone.includes(digits))),
  );
  return (
    <Section title={`원생 ${rows.length}명`}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-56">
          <span className="sr-only">원생 찾기</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름이나 학부모 번호" className="pl-9" />
        </label>
        <FilterChip selected={showLeft} onClick={() => setShowLeft(!showLeft)}>
          퇴원생 포함
        </FilterChip>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="원생이 없어요" />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          {rows.map((student) => (
            <li key={student.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm">
              <span className="font-semibold text-text-primary">{student.name}</span>
              {student.status !== "ACTIVE" ? <StatusBadge>{STUDENT_STATUS_LABEL[student.status]}</StatusBadge> : null}
              <span className="text-text-secondary">{student.className ?? "반 없음"}</span>
              <span className="text-text-secondary">학부모 {phone(student.parentPhone)}</span>
              <span className="text-text-secondary">{student.monthlyFee != null ? won(student.monthlyFee) : "수강료 반 기준"}</span>
              <span className="text-text-tertiary">시작 {dateOnly(student.startDate)}</span>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => onEdit(student)}>
                <Pencil size={14} /> 고치기
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function InvoicesTab({ data, month, setMonth }: { data: Detail; month: string; setMonth: (month: string) => void }) {
  const total = data.invoices.filter((invoice) => invoice.status !== "CANCELLED").reduce((sum, invoice) => sum + invoice.amount, 0);
  const paid = data.invoices.filter((invoice) => invoice.status === "PAID").reduce((sum, invoice) => sum + invoice.amount, 0);
  return (
    <Section
      title={`${monthLabel(month)} 청구 ${data.invoices.length}건`}
      action={
        <span className="flex items-center rounded-xl bg-surface shadow-card">
          <IconButton aria-label="이전 달" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft size={18} />
          </IconButton>
          <IconButton aria-label="다음 달" onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight size={18} />
          </IconButton>
        </span>
      }
    >
      <p className="mb-2 text-sm text-text-secondary">
        청구 {won(total)} · 완납 {won(paid)}. 청구서는 학원이 수납 화면에서 직접 고칠 수 있어서 여기서는 보기만 해요.
      </p>
      {data.invoices.length === 0 ? (
        <EmptyState title="이 달 청구가 없어요" />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          {data.invoices.map((invoice) => (
            <li key={invoice.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm">
              <span className="font-semibold text-text-primary">{invoice.studentName}</span>
              <span className="text-text-secondary">{invoice.title ?? "월 수강료"}</span>
              <span className="tabular-nums text-text-primary">{won(invoice.amount)}</span>
              <StatusBadge tone={invoice.status === "PAID" ? "success" : invoice.status === "REPORTED" ? "info" : invoice.status === "CANCELLED" ? "neutral" : "warning"}>
                {INVOICE_STATUS_LABEL[invoice.status] ?? invoice.status}
              </StatusBadge>
              <span className="text-text-tertiary">
                {invoice.sentAt ? `보냄 ${dateTime(invoice.sentAt)}` : "아직 안 보냄"}
                {invoice.remindCount ? ` · 다시 안내 ${invoice.remindCount}번` : ""}
                {invoice.reportedAt ? ` · 입금 알림 ${dateTime(invoice.reportedAt)}(${invoice.depositorName ?? "-"})` : ""}
                {invoice.paidAt ? ` · 완납 ${dateTime(invoice.paidAt)}` : ""}
              </span>
              {invoice.lastSendError ? <span className="w-full text-xs text-danger">마지막 발송 실패: {invoice.lastSendError}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function MessagesTab({ messages }: { messages: Detail["messages"] }) {
  const [failedOnly, setFailedOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const rows = failedOnly ? messages.filter((message) => message.status === "FAILED") : messages;
  return (
    <Section
      title="발송 기록(최근 100건)"
      action={
        <FilterChip selected={failedOnly} onClick={() => setFailedOnly(!failedOnly)}>
          실패만
        </FilterChip>
      }
    >
      {rows.length === 0 ? (
        <EmptyState title={failedOnly ? "실패한 발송이 없어요" : "보낸 메시지가 없어요"} />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          {rows.map((message) => (
            <li key={message.id}>
              <button type="button" onClick={() => setOpen(open === message.id ? null : message.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-left text-sm hover:bg-surface-muted">
                <span className="w-24 shrink-0 text-text-tertiary">{dateTime(message.createdAt)}</span>
                <StatusBadge tone={message.status === "FAILED" ? "danger" : "success"}>{message.status === "FAILED" ? "실패" : "보냄"}</StatusBadge>
                <span className="text-text-secondary">{MESSAGE_KIND_LABEL[message.kind] ?? message.kind}</span>
                <span className="text-text-secondary">{message.channel === "MOCK" ? "테스트" : message.channel === "ALIMTALK" ? "알림톡" : message.channel}</span>
                <span className="font-medium text-text-primary">{message.studentName ?? "-"}</span>
                <span className="text-text-tertiary">{phone(message.recipientPhone)}</span>
                {message.friendlyError ? <span className="w-full text-xs text-danger">{message.friendlyError} · 원문: {message.error}</span> : null}
              </button>
              {open === message.id ? <pre className="mx-4 mb-3 whitespace-pre-wrap rounded-xl bg-surface-muted p-3 text-xs leading-5 text-text-secondary">{message.text}</pre> : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function RequestsTab({ requests }: { requests: Detail["requests"] }) {
  return (
    <Section title="이 학원 요청">
      {requests.length === 0 ? (
        <EmptyState title="받은 요청이 없어요" />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          {requests.map((request) => (
            <li key={request.id}>
              <Link href={`/admin/requests?id=${request.id}`} className="block px-4 py-3 text-sm hover:bg-surface-muted">
                <span className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={SUPPORT_STATUS_TONE[request.status]}>{SUPPORT_STATUS_LABEL[request.status]}</StatusBadge>
                  <span className="text-text-secondary">{SUPPORT_CATEGORY_LABEL[request.category]}</span>
                  <span className="text-text-tertiary">
                    {request.userName ?? "-"} · {dateTime(request.createdAt)}
                  </span>
                </span>
                <span className="mt-1 block whitespace-pre-line text-text-primary">{request.content}</span>
                {request.reply ? <span className="mt-1 block text-text-secondary">답변: {request.reply}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** 수정 시트 공통: 이유는 반드시 */
function ReasonField({ value, onChange, requestId }: { value: string; onChange: (value: string) => void; requestId?: string }) {
  return (
    <Field label="수정 이유" hint={requestId ? "요청 처리로 기록돼요." : "예: 학원 관리자 전화 요청(11/30), 학부모 번호 오타"}>
      <Textarea rows={2} value={value} maxLength={300} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

function AcademyEditSheet({ academy, requestId, onClose, onDone }: { academy: Detail["academy"]; requestId?: string; onClose: () => void; onDone: (text: string) => void }) {
  const [form, setForm] = useState({
    name: academy.name,
    phone: formatPhoneInput(academy.phone ?? ""),
    address: academy.address,
    bankName: academy.bankName ?? "",
    bankAccount: academy.bankAccount ?? "",
    bankHolder: academy.bankHolder ?? "",
    status: academy.status,
    isDemo: academy.isDemo,
    plan: academy.plan,
  });
  const [reason, setReason] = useState(requestId ? "학원 요청 처리" : "");
  const save = useMutation({
    mutationFn: () => api.patch<{ changed: string[] }>(`/admin/academies/${academy.id}`, { ...form, reason, requestId }),
    onSuccess: (data) => onDone(`${academy.name} 학원 정보를 고쳤어요(${data.changed.map((key) => FIELD_LABEL[key] ?? key).join(", ")}). 수정 기록에 남았어요.`),
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });
  return (
    <Sheet open onClose={onClose} title="학원 정보 고치기" description="고친 내용과 이유는 수정 기록에 남아요. 학원에는 따로 알리지 않아요.">
      <div className="space-y-3">
        <Field label="학원 이름">
          <Input value={form.name} maxLength={60} onChange={set("name")} />
        </Field>
        <Field label="학원 전화" optional>
          <Input value={form.phone} inputMode="tel" maxLength={30} onChange={(e) => setForm({ ...form, phone: formatPhoneInput(e.target.value) })} />
        </Field>
        <Field label="주소">
          <Input value={form.address} maxLength={200} onChange={set("address")} />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="은행" optional>
            <Input value={form.bankName} maxLength={30} onChange={set("bankName")} />
          </Field>
          <Field label="계좌" optional className="col-span-2">
            <Input value={form.bankAccount} maxLength={40} onChange={set("bankAccount")} />
          </Field>
        </div>
        <Field label="예금주" optional>
          <Input value={form.bankHolder} maxLength={30} onChange={set("bankHolder")} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="상태">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as "ACTIVE" | "INACTIVE" })}>
              <option value="ACTIVE">사용 중</option>
              <option value="INACTIVE">중지</option>
            </Select>
          </Field>
          <Field label="체험 학원">
            <Select value={form.isDemo ? "yes" : "no"} onChange={(e) => setForm({ ...form, isDemo: e.target.value === "yes" })}>
              <option value="no">아니요(실제 발송)</option>
              <option value="yes">예(문자 안 나감)</option>
            </Select>
          </Field>
        </div>
        <Field label="요금제" hint={`차량 기능은 ${planLabel(requiredPlan("SHUTTLE"))}부터예요. 낮추면 차량 화면·운행 링크·학부모 차량 링크가 바로 잠겨요(노선 기록은 남아요). 바뀐 요금은 다음 이용료 청구부터 적용돼요.`}>
          <Select value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value as AcademyPlan })}>
            {(Object.keys(PLANS) as AcademyPlan[]).map((plan) => (
              <option key={plan} value={plan}>
                {PLANS[plan].label} · {PLANS[plan].summary}
              </option>
            ))}
          </Select>
        </Field>
        <ReasonField value={reason} onChange={setReason} requestId={requestId} />
        {save.error ? <Notice tone="danger">{errorText(save.error)}</Notice> : null}
        <Button size="lg" className="w-full" disabled={reason.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "저장하는 중…" : "저장"}
        </Button>
      </div>
    </Sheet>
  );
}

function StudentEditSheet({ student, requestId, onClose, onDone }: { student: Detail["students"][number]; requestId?: string; onClose: () => void; onDone: (text: string) => void }) {
  const [form, setForm] = useState({
    name: student.name,
    parentPhone: phone(student.parentPhone),
    monthlyFee: student.monthlyFee == null ? "" : String(student.monthlyFee),
    status: student.status,
    startDate: student.startDate ? new Date(new Date(student.startDate).getTime() + 9 * 3600e3).toISOString().slice(0, 10) : "",
  });
  const [reason, setReason] = useState(requestId ? "학원 요청 처리" : "");
  const save = useMutation({
    mutationFn: () =>
      api.patch<{ changed: string[] }>(`/admin/students/${student.id}`, {
        name: form.name,
        parentPhone: form.parentPhone,
        monthlyFee: form.monthlyFee === "" ? undefined : Number(form.monthlyFee.replace(/\D/g, "")),
        status: form.status,
        startDate: form.startDate || undefined,
        reason,
        requestId,
      }),
    onSuccess: (data) => onDone(`${student.name} 원생 정보를 고쳤어요(${data.changed.map((key) => FIELD_LABEL[key] ?? key).join(", ")}). 수정 기록에 남았어요.`),
  });
  return (
    <Sheet open onClose={onClose} title={`${student.name} 원생 고치기`} description="청구서 금액은 바뀌지 않아요(다음 청구부터 반영). 고친 내용은 수정 기록에 남아요.">
      <div className="space-y-3">
        <Field label="이름">
          <Input value={form.name} maxLength={30} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="학부모 휴대폰">
          <Input value={form.parentPhone} inputMode="tel" maxLength={20} onChange={(e) => setForm({ ...form, parentPhone: formatPhoneInput(e.target.value) })} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="월 수강료" optional hint="비우면 그대로">
            <Input value={form.monthlyFee} inputMode="numeric" onChange={(e) => setForm({ ...form, monthlyFee: e.target.value })} />
          </Field>
          <Field label="수업 시작일">
            <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          </Field>
        </div>
        <Field label="상태">
          <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })}>
            <option value="ACTIVE">재원</option>
            <option value="PAUSED">휴원</option>
            <option value="LEFT">퇴원</option>
          </Select>
        </Field>
        <ReasonField value={reason} onChange={setReason} requestId={requestId} />
        {save.error ? <Notice tone="danger">{errorText(save.error)}</Notice> : null}
        <Button size="lg" className="w-full" disabled={reason.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "저장하는 중…" : "저장"}
        </Button>
      </div>
    </Sheet>
  );
}
