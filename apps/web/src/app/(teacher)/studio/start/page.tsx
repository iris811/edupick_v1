"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, Copy, Hourglass, Sparkles, UsersRound } from "lucide-react";
import { LoginRequiredCard } from "@/components/auth/LoginRequiredCard";
import { StatusBadge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Notice, Sheet } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { FilterChip } from "@/components/ui/FilterChip";
import { Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { formatPhoneInput } from "@/lib/phone";
import { payDayLabel, type StudioAcademy, TITLE_CHOICES, useStudioAcademies } from "@/lib/studio";
import { useProtectedPage } from "@/lib/use-protected-page";
import { cn } from "@/lib/utils";

const CATEGORY_CHOICES = ["피아노", "미술", "발레", "태권도", "수영", "축구", "농구", "줄넘기", "댄스", "영어", "수학", "코딩"];
const TOTAL_STEPS = 5;
const errorText = (error: unknown) => (error instanceof Error ? error.message : "요청에 실패했어요.");

interface Duplicate {
  id: string;
  name: string;
  area: string;
}
interface MyJoinRequest {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  academyId: string;
  academyName: string;
  createdAt: string;
}

/** 사업자등록번호 검증번호(서버 biz-no.ts와 같은 규칙) */
function bizNoValid(raw: string) {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 10) return false;
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(d[i]) * w[i];
  sum += Math.floor((Number(d[8]) * 5) / 10);
  return (10 - (sum % 10)) % 10 === Number(d[9]);
}
const formatBizNo = (raw: string) => {
  const d = raw.replace(/\D/g, "").slice(0, 10);
  return d.length <= 3 ? d : d.length <= 5 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`;
};

function Progress({ step }: { step: number }) {
  return (
    <div className="mt-4" aria-label={`${TOTAL_STEPS}단계 중 ${step}단계`}>
      <div className="flex gap-1.5">
        {Array.from({ length: TOTAL_STEPS }, (_, i) => (
          <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < step ? "bg-primary" : "bg-line")} />
        ))}
      </div>
      <p className="mt-2 text-xs font-semibold text-text-tertiary">
        {step}/{TOTAL_STEPS}단계{step > 1 ? " · 건너뛰어도 나중에 홈에서 이어서 할 수 있어요" : ""}
      </p>
    </div>
  );
}

/**
 * 학원 처음 설정(마법사). 1단계(학원 기본)만 필수, 나머지는 건너뛸 수 있다.
 * 1 학원 기본 → 2 수강료 받는 날 → 3 원생 불러오기 → 4 입금 계좌 → 5 함께 쓸 선생님 → 홈.
 * 같은 학원이 이미 있으면 합류 요청, 먼저 보고 싶으면 체험 학원.
 */
export default function StudioStartPage() {
  const router = useRouter();
  const { mounted, canUseProtectedApi } = useProtectedPage();
  const { query, academies, academy, select } = useStudioAcademies(canUseProtectedApi);
  const [forceNew, setForceNew] = useState(false);
  useEffect(() => setForceNew(new URLSearchParams(window.location.search).get("new") === "1"), []);
  const myRequests = useQuery({
    queryKey: ["my-join-requests"],
    queryFn: () => api.get<MyJoinRequest[]>("/studio/join-requests/mine"),
    enabled: canUseProtectedApi,
  });

  if (!mounted || (canUseProtectedApi && query.isLoading)) return <Skeleton className="m-4 h-72" />;
  if (!canUseProtectedApi) return <div className="p-4"><LoginRequiredCard description="학원을 시작하려면 로그인해 주세요." /></div>;

  const real = academies.filter((item) => !item.isDemo);
  // 이어서 할 학원: 고른 학원이 설정 중이면 그 학원, 아니면 설정 중인 첫 학원
  const inProgress = academy && !academy.isDemo && academy.onboardingStep ? academy : (real.find((item) => item.onboardingStep) ?? null);
  const pending = (myRequests.data ?? []).filter((item) => item.status === "PENDING");

  let body: React.ReactNode;
  if (forceNew || real.length === 0) {
    body = (
      <>
        {pending.length ? (
          <Notice tone="info" className="mt-4">
            <b>{pending.map((item) => item.academyName).join(", ")}</b>에 합류 요청을 보냈어요. 학원 관리자가 승인하면 그 학원을 바로 쓸 수 있어요. 승인 전에 이 화면을 다시 열면 확인할 수 있어요.
          </Notice>
        ) : null}
        <AcademyBasics
          onCreated={(id) => {
            select(id);
            setForceNew(false);
            router.replace("/studio/start");
          }}
          onDemo={(id) => {
            select(id);
            router.push("/studio");
          }}
        />
      </>
    );
  } else if (inProgress) {
    body = <NextSteps key={inProgress.id} academy={inProgress} onDone={() => router.push("/studio")} />;
  } else {
    body = (
      <div className="mt-8 rounded-2xl bg-surface p-5 text-center shadow-card">
        <Check size={28} className="mx-auto text-success" />
        <p className="mt-2 text-lg font-bold text-text-primary">학원 설정을 마쳤어요</p>
        <p className="mt-1 text-sm text-text-secondary">남은 일은 홈의 ‘오늘 할 일’에서 이어서 하면 돼요.</p>
        <div className="mt-4 flex flex-col gap-2">
          <ButtonLink href="/studio">홈으로</ButtonLink>
          <Button variant="ghost" onClick={() => setForceNew(true)}>
            다른 학원 하나 더 만들기
          </Button>
        </div>
      </div>
    );
  }

  return <main className="px-4 pb-10 pt-6">{body}</main>;
}

// ─── 1단계: 학원 기본 ───

function AcademyBasics({ onCreated, onDemo }: { onCreated: (academyId: string) => void; onDemo: (academyId: string) => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: "", address: "", phone: "", bizNo: "" });
  const [categories, setCategories] = useState<string[]>([]);
  const [customCategory, setCustomCategory] = useState("");
  const [title, setTitle] = useState<string>("원장");
  const [customTitle, setCustomTitle] = useState("");
  const [duplicates, setDuplicates] = useState<Duplicate[] | null>(null);
  const [requested, setRequested] = useState<string | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);

  const allCategories = [...categories, ...customCategory.split(",").map((item) => item.trim()).filter(Boolean)];
  const ownerTitle = title === "기타" ? customTitle.trim() : title;
  const phoneDigits = form.phone.replace(/\D/g, "");
  const bizInvalid = form.bizNo.trim() !== "" && !bizNoValid(form.bizNo);
  const ready = form.name.trim() && form.address.trim() && phoneDigits.length >= 9 && allCategories.length > 0 && ownerTitle && !bizInvalid;

  const create = useMutation({
    mutationFn: () =>
      api.post<{ id: string }>("/academies", {
        name: form.name.trim(),
        address: form.address.trim(),
        phone: form.phone,
        categories: allCategories,
        ownerTitle,
        bizNo: form.bizNo.trim() || undefined,
        onboarding: true,
      }),
    onSuccess: async (academy) => {
      await queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      onCreated(academy.id);
    },
  });
  const check = useMutation({
    mutationFn: () => api.get<Duplicate[]>("/studio/academy-duplicates", { name: form.name.trim(), phone: form.phone, address: form.address.trim() }),
    onSuccess: (found) => (found.length ? setDuplicates(found) : create.mutate()),
  });
  const join = useMutation({
    mutationFn: (dup: Duplicate) => api.post(`/studio/academies/${dup.id}/join-requests`, { title: ownerTitle }),
    onSuccess: (_data, dup) => {
      setRequested(dup.name);
      setDuplicates(null);
      void queryClient.invalidateQueries({ queryKey: ["my-join-requests"] });
    },
  });

  const toggle = (item: string) => setCategories((list) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]));

  return (
    <>
      <p className="text-sm font-semibold text-primary">학원 시작하기</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">어떤 학원인가요?</h1>
      <p className="mt-1 text-sm leading-6 text-text-secondary">학원 정보를 넣으면 학원이 만들어지고, 만든 분이 이 학원의 ‘학원 관리자’가 돼요. 원장님이 아니어도 괜찮아요. 나중에 원장님을 초대해 넘길 수 있어요.</p>
      <Progress step={1} />

      <button
        type="button"
        onClick={() => setDemoOpen(true)}
        className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-primary-soft px-4 py-3 text-left hover:opacity-90"
      >
        <Sparkles size={20} className="shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-text-primary">먼저 체험 학원으로 둘러보기</span>
          <span className="block text-sm text-text-secondary">예시 원생·청구가 들어 있는 학원을 만들어 드려요. 문자는 나가지 않아요.</span>
        </span>
      </button>

      {requested ? (
        <Notice tone="success" className="mt-4">
          {requested}에 합류 요청을 보냈어요. 학원 관리자가 승인하면 바로 쓸 수 있어요.
        </Notice>
      ) : null}

      <div className="mt-5 space-y-4 rounded-2xl bg-surface p-4 shadow-card">
        <Field label="학원 이름">
          <Input value={form.name} maxLength={40} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="예: 해오름 피아노" />
        </Field>
        <div>
          <p className="text-sm font-medium text-text-secondary">가르치는 분야</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {CATEGORY_CHOICES.map((item) => (
              <FilterChip key={item} selected={categories.includes(item)} onClick={() => toggle(item)}>
                {item}
              </FilterChip>
            ))}
          </div>
          <Input className="mt-2" value={customCategory} onChange={(e) => setCustomCategory(e.target.value)} placeholder="목록에 없으면 직접(쉼표로 여러 개)" aria-label="분야 직접 입력" />
        </div>
        <Field label="주소" hint="도로명 주소로 적어 주세요. 위치는 자동으로 찾아요.">
          <Input value={form.address} maxLength={200} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="예: 서울 서초구 서초대로 123" />
        </Field>
        <Field label="학원 대표 전화" hint="학부모 결제 안내에 ‘학원 문의’로 보여요. 휴대폰이어도 돼요.">
          <Input inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: formatPhoneInput(e.target.value) })} placeholder="숫자만 입력 (0212345678)" />
        </Field>
        <div>
          <p className="text-sm font-medium text-text-secondary">나는 이 학원의</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[...TITLE_CHOICES, "기타"].map((item) => (
              <FilterChip key={item} selected={title === item} onClick={() => setTitle(item)}>
                {item}
              </FilterChip>
            ))}
          </div>
          {title === "기타" ? <Input className="mt-2" value={customTitle} maxLength={20} onChange={(e) => setCustomTitle(e.target.value)} placeholder="예: 행정 담당, 코치" aria-label="직함 직접 입력" /> : null}
          {title !== "원장" ? <p className="mt-2 text-xs leading-5 text-text-tertiary">설정을 마친 뒤 원장님을 초대하면, 원장님께 ‘학원 관리자’를 넘길 수 있어요.</p> : null}
        </div>
        <Field label="사업자등록번호" optional hint="있으면 넣어 주세요. 운영팀 확인이 빨라져요. 교습소·개인 레슨은 비워 두셔도 돼요." error={bizInvalid ? "번호를 다시 확인해 주세요(숫자 10자리)." : undefined}>
          <Input inputMode="numeric" value={form.bizNo} onChange={(e) => setForm({ ...form, bizNo: formatBizNo(e.target.value) })} placeholder="000-00-00000" />
        </Field>
        {check.error ? <Notice tone="danger">{errorText(check.error)}</Notice> : null}
        {create.error ? <Notice tone="danger">{errorText(create.error)}</Notice> : null}
        <Button size="lg" className="w-full" disabled={!ready || check.isPending || create.isPending} onClick={() => check.mutate()}>
          {check.isPending || create.isPending ? "만드는 중…" : "학원 만들기"}
        </Button>
        <p className="text-center text-xs text-text-tertiary">학원을 만들어도 학부모에게는 아무것도 가지 않아요.</p>
      </div>

      <Sheet open={duplicates !== null} onClose={() => setDuplicates(null)} title="이미 에듀픽을 쓰는 학원 같아요" description="같은 전화번호나 같은 이름·주소의 학원이 있어요. 같은 학원이면 합류 요청을 보내 주세요. 그 학원 관리자가 승인하면 함께 써요.">
        <ul className="space-y-2">
          {(duplicates ?? []).map((dup) => (
            <li key={dup.id} className="flex items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3">
              <Building2 size={20} className="shrink-0 text-text-tertiary" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-text-primary">{dup.name}</span>
                <span className="block text-sm text-text-secondary">{dup.area}</span>
              </span>
              <Button size="sm" disabled={join.isPending} onClick={() => join.mutate(dup)}>
                합류 요청
              </Button>
            </li>
          ))}
        </ul>
        {join.error ? <Notice tone="danger" className="mt-3">{errorText(join.error)}</Notice> : null}
        <Button
          variant="outline"
          className="mt-4 w-full"
          disabled={create.isPending}
          onClick={() => {
            setDuplicates(null);
            create.mutate();
          }}
        >
          다른 학원이에요, 새로 만들기
        </Button>
      </Sheet>

      <DemoSheet open={demoOpen} onClose={() => setDemoOpen(false)} onCreated={onDemo} />
    </>
  );
}

function DemoSheet({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (academyId: string) => void }) {
  const queryClient = useQueryClient();
  const kinds = useQuery({ queryKey: ["demo-kinds"], queryFn: () => api.get<Array<{ kind: string; label: string; name: string }>>("/studio/demo-academies/kinds"), enabled: open });
  const make = useMutation({
    mutationFn: (kind: string) => api.post<{ academyId: string }>("/studio/demo-academies", { kind }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      onCreated(data.academyId);
    },
  });
  return (
    <Sheet open={open} onClose={onClose} title="체험 학원으로 둘러보기" description="예시 원생·반·3개월치 청구·대기자·차량이 들어 있는 학원을 만들어 드려요. 문자·카카오톡은 실제로 나가지 않아요. 내 학원은 언제든 따로 만들 수 있어요.">
      {kinds.isLoading ? <Skeleton className="h-40" /> : null}
      <div className="grid grid-cols-2 gap-2">
        {(kinds.data ?? []).map((item) => (
          <Button key={item.kind} variant="outline" className="h-auto flex-col py-3" disabled={make.isPending} onClick={() => make.mutate(item.kind)}>
            <span className="text-[15px] font-semibold">{item.label}</span>
            <span className="text-xs font-normal text-text-tertiary">{item.name}</span>
          </Button>
        ))}
      </div>
      {make.isPending ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-text-secondary">
          <Hourglass size={16} /> 체험 학원을 만드는 중이에요. 10초쯤 걸려요.
        </p>
      ) : null}
      {make.error ? <Notice tone="danger" className="mt-3">{errorText(make.error)}</Notice> : null}
    </Sheet>
  );
}

// ─── 2~5단계 ───

function NextSteps({ academy, onDone }: { academy: StudioAcademy; onDone: () => void }) {
  const queryClient = useQueryClient();
  const step = academy.onboardingStep ?? 2;
  const go = useMutation({
    mutationFn: (next: number | null) => api.put(`/studio/academies/${academy.id}/onboarding`, { step: next }),
    onSuccess: async (_data, next) => {
      await queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      if (next === null) onDone();
    },
  });
  const next = () => go.mutate(step >= TOTAL_STEPS ? null : step + 1);

  return (
    <>
      <p className="text-sm font-semibold text-primary">{academy.name}</p>
      {step === 2 ? <PayDayStep academy={academy} onNext={next} /> : null}
      {step === 3 ? <StudentsStep academy={academy} onNext={next} beforeLeave={() => go.mutateAsync(4)} /> : null}
      {step === 4 ? <BankStep academy={academy} onNext={next} /> : null}
      {step === 5 ? <TeamStep academy={academy} onNext={next} /> : null}
      {go.error ? <Notice tone="danger" className="mt-3">{errorText(go.error)}</Notice> : null}
    </>
  );
}

function StepHead({ step, title, description }: { step: number; title: string; description: string }) {
  return (
    <>
      <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">{title}</h1>
      <p className="mt-1 text-sm leading-6 text-text-secondary">{description}</p>
      <Progress step={step} />
    </>
  );
}

function SkipButton({ onClick, label = "나중에 할게요" }: { onClick: () => void; label?: string }) {
  return (
    <Button variant="ghost" className="mt-2 w-full" onClick={onClick}>
      {label}
    </Button>
  );
}

function PayDayStep({ academy, onNext }: { academy: StudioAcademy; onNext: () => void }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState(academy.payDayMode);
  const [day, setDay] = useState(academy.payDay);
  const save = useMutation({
    mutationFn: () => api.patch(`/studio/academies/${academy.id}/pay-day`, { mode, day, autoNotice: academy.autoInvoiceEnabled, daysBefore: academy.autoInvoiceDaysBefore }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      onNext();
    },
  });
  return (
    <>
      <StepHead step={2} title="수강료는 언제 받나요?" description="학부모에게 보내는 납부 안내의 납부일이에요. 원생마다 따로 정할 수도 있고, 나중에 수납 화면에서 바꿀 수 있어요." />
      <div className="mt-5 space-y-2">
        {(
          [
            ["FIXED", "모두 같은 날", "예: 매달 10일"],
            ["START_DAY", "원생마다 수업 시작일", "예: 5일에 시작한 원생은 매달 5일"],
          ] as const
        ).map(([value, label, hint]) => (
          <button
            key={value}
            type="button"
            onClick={() => setMode(value)}
            aria-pressed={mode === value}
            className={cn("flex w-full items-center gap-3 rounded-2xl border-2 bg-surface px-4 py-3 text-left", mode === value ? "border-primary" : "border-transparent shadow-card")}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-text-primary">{label}</span>
              <span className="block text-sm text-text-secondary">{hint}</span>
            </span>
            {mode === value ? <Check size={20} className="text-primary" /> : null}
          </button>
        ))}
      </div>
      {mode === "FIXED" ? (
        <Field label="납부일" className="mt-4">
          <select value={day} onChange={(e) => setDay(Number(e.target.value))} className="h-12 w-full rounded-xl border border-line bg-surface px-3 text-base">
            {[...Array.from({ length: 28 }, (_, i) => i + 1), 31].map((value) => (
              <option key={value} value={value}>
                {payDayLabel(value)}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      {save.error ? <Notice tone="danger" className="mt-3">{errorText(save.error)}</Notice> : null}
      <Button size="lg" className="mt-5 w-full" disabled={save.isPending} onClick={() => save.mutate()}>
        다음
      </Button>
      <SkipButton onClick={onNext} />
    </>
  );
}

function StudentsStep({ academy, onNext, beforeLeave }: { academy: StudioAcademy; onNext: () => void; beforeLeave: () => Promise<unknown> }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const goAdd = async () => {
    setLeaving(true);
    await beforeLeave(); // 돌아오면 다음 단계(계좌)부터
    router.push("/studio/roster?add=1&from=start");
  };
  return (
    <>
      <StepHead step={3} title="원생을 불러올까요?" description="쓰던 엑셀·구글시트 명단을 그대로 붙여 넣거나, 한 명씩 넣을 수 있어요. 이름, 학부모 휴대폰, 수업 시작일만 있으면 돼요." />
      <div className="mt-5 rounded-2xl bg-surface p-4 shadow-card">
        <p className="flex items-center gap-2 text-[15px] font-semibold text-text-primary">
          <UsersRound size={18} className="text-primary" /> 원생 {academy.activeStudentCount ?? 0}명 등록됨
        </p>
        <p className="mt-1 text-sm leading-6 text-text-secondary">원생을 등록해도 학부모에게는 아무것도 가지 않아요. 안내는 수납·공지에서 직접 보낼 때만 가요.</p>
      </div>
      <Button size="lg" className="mt-5 w-full" disabled={leaving} onClick={goAdd}>
        원생 등록하기(엑셀 붙여넣기 / 한 명씩)
      </Button>
      <SkipButton onClick={onNext} />
    </>
  );
}

function BankStep({ academy, onNext }: { academy: StudioAcademy; onNext: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ bankName: academy.bankName ?? "", bankAccount: academy.bankAccount ?? "", bankHolder: academy.bankHolder ?? "" });
  const filled = form.bankName.trim() && form.bankAccount.trim() && form.bankHolder.trim();
  const save = useMutation({
    mutationFn: () => api.patch(`/studio/academies/${academy.id}/bank-account`, form),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      onNext();
    },
  });
  return (
    <>
      <StepHead step={4} title="수강료 받을 계좌" description="학부모가 받는 결제 안내 화면에 이 계좌가 보여요. 첫 청구를 보내기 전에는 꼭 넣어 주세요." />
      <div className="mt-5 space-y-3 rounded-2xl bg-surface p-4 shadow-card">
        <Field label="은행">
          <Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="예: 국민은행" />
        </Field>
        <Field label="계좌번호">
          <Input inputMode="numeric" value={form.bankAccount} onChange={(e) => setForm({ ...form, bankAccount: e.target.value.replace(/[^\d-]/g, "") })} placeholder="숫자와 - 만 입력" />
        </Field>
        <Field label="예금주">
          <Input value={form.bankHolder} onChange={(e) => setForm({ ...form, bankHolder: e.target.value })} placeholder="예: 김OO(해오름 피아노)" />
        </Field>
      </div>
      {save.error ? <Notice tone="danger" className="mt-3">{errorText(save.error)}</Notice> : null}
      <Button size="lg" className="mt-5 w-full" disabled={!filled || save.isPending} onClick={() => save.mutate()}>
        저장하고 다음
      </Button>
      <SkipButton onClick={onNext} />
    </>
  );
}

function TeamStep({ academy, onNext }: { academy: StudioAcademy; onNext: () => void }) {
  const notOwnerTitle = academy.ownerTitle && academy.ownerTitle !== "원장";
  const [role, setRole] = useState<"MANAGER" | "TEACHER">(notOwnerTitle ? "MANAGER" : "TEACHER");
  const [copied, setCopied] = useState(false);
  const invite = useMutation({ mutationFn: () => api.post<{ url: string }>(`/studio/academies/${academy.id}/team-invites`, { role }) });
  return (
    <>
      <StepHead step={5} title="함께 쓸 선생님이 있나요?" description="초대 링크를 카카오톡으로 보내면, 선생님이 가입하고 바로 이 학원을 함께 써요. 링크는 7일 동안 한 사람만 쓸 수 있어요." />
      {notOwnerTitle ? (
        <Notice tone="info" className="mt-4">
          원장님도 초대해 보세요. ‘관리자’로 초대하고 원장님이 들어오시면, 선생님 화면에서 ‘학원 관리자 넘기기’로 넘길 수 있어요.
        </Notice>
      ) : null}
      <div className="mt-5 rounded-2xl bg-surface p-4 shadow-card">
        <p className="text-sm font-medium text-text-secondary">어떤 권한으로 초대할까요?</p>
        <div className="mt-2 flex gap-1.5">
          <FilterChip selected={role === "MANAGER"} onClick={() => setRole("MANAGER")}>
            관리자(수납 포함)
          </FilterChip>
          <FilterChip selected={role === "TEACHER"} onClick={() => setRole("TEACHER")}>
            강사(담당 반만)
          </FilterChip>
        </div>
        {invite.data ? (
          <div className="mt-3 rounded-xl bg-surface-muted p-3">
            <p className="break-all text-sm text-text-primary">{invite.data.url}</p>
            <Button
              size="sm"
              variant="outline"
              className="mt-2"
              onClick={() => {
                void navigator.clipboard?.writeText(invite.data!.url).then(() => setCopied(true));
              }}
            >
              <Copy size={14} /> {copied ? "복사했어요" : "링크 복사"}
            </Button>
          </div>
        ) : (
          <Button className="mt-3 w-full" variant="secondary" disabled={invite.isPending} onClick={() => invite.mutate()}>
            초대 링크 만들기
          </Button>
        )}
        {invite.error ? <Notice tone="danger" className="mt-3">{errorText(invite.error)}</Notice> : null}
      </div>
      <Button size="lg" className="mt-5 w-full" onClick={onNext}>
        설정 마치기
      </Button>
      {!invite.data ? <SkipButton onClick={onNext} label="혼자 쓸게요" /> : null}
      <p className="mt-3 flex items-center justify-center gap-1 text-xs text-text-tertiary">
        <StatusBadge tone="info">새 학원</StatusBadge> 운영팀 확인 전까지 학부모 메시지는 하루 50건까지예요.
      </p>
    </>
  );
}
