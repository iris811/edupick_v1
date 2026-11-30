"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronRight, MapPin, Phone, Plus } from "lucide-react";
import { LoginRequiredCard } from "@/components/auth/LoginRequiredCard";
import { SwitchToTeacherCard } from "@/components/teacher/SwitchToTeacherCard";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice, Sheet } from "@/components/ui/Feedback";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { PageHeader, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { isOperatorRole } from "@/lib/role-ui";
import { useProtectedPage } from "@/lib/use-protected-page";
import { formatPhoneInput } from "@/lib/phone";

interface OwnedAcademy {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  phone: string | null;
  categories: string[];
  description: string | null;
  hasShuttle: boolean;
  hasParking: boolean;
  monthlyFeeMin: number | null;
  monthlyFeeMax: number | null;
  bankName: string | null;
  bankAccount: string | null;
  bankHolder: string | null;
  metrics: { classCount: number; openClassCount: number; activeEnrollmentCount: number };
}

interface FormState {
  name: string;
  categories: string;
  address: string;
  phone: string;
  description: string;
  monthlyFeeMin: string;
  monthlyFeeMax: string;
  hasShuttle: boolean;
  hasParking: boolean;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
}

// 위치(좌표)는 서버가 주소로 자동으로 찾는다(학원 찾기 기능에서만 쓰인다)
const emptyForm: FormState = {
  name: "",
  categories: "",
  address: "",
  phone: "",
  description: "",
  monthlyFeeMin: "",
  monthlyFeeMax: "",
  hasShuttle: false,
  hasParking: false,
  bankName: "",
  bankAccount: "",
  bankHolder: "",
};

const toForm = (academy: OwnedAcademy): FormState => ({
  name: academy.name,
  categories: academy.categories.join(", "),
  address: academy.address,
  phone: academy.phone ?? "",
  description: academy.description ?? "",
  monthlyFeeMin: academy.monthlyFeeMin ? String(academy.monthlyFeeMin) : "",
  monthlyFeeMax: academy.monthlyFeeMax ? String(academy.monthlyFeeMax) : "",
  hasShuttle: academy.hasShuttle,
  hasParking: academy.hasParking,
  bankName: academy.bankName ?? "",
  bankAccount: academy.bankAccount ?? "",
  bankHolder: academy.bankHolder ?? "",
});

const digits = (value: string) => {
  const number = Number(value.replace(/[^\d]/g, ""));
  return number > 0 ? number : undefined;
};

function AcademyForm({
  editing,
  onDone,
}: {
  editing: OwnedAcademy | null;
  onDone: (created: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(editing ? toForm(editing) : emptyForm);
  const set = (patch: Partial<FormState>) => setForm((current) => ({ ...current, ...patch }));
  const categories = form.categories.split(",").map((item) => item.trim()).filter(Boolean);
  // 입금 계좌는 세 칸을 모두 채우거나 모두 비운다(수납 화면에서도 같은 계좌를 고칠 수 있다)
  const bankFields = [form.bankName, form.bankAccount, form.bankHolder].map((value) => value.trim());
  const bankFilled = bankFields.every(Boolean);
  const bankPartial = !bankFilled && bankFields.some(Boolean);
  const bankChanged =
    bankFilled &&
    (bankFields[0] !== (editing?.bankName ?? "") || bankFields[1] !== (editing?.bankAccount ?? "") || bankFields[2] !== (editing?.bankHolder ?? ""));
  const canSubmit = form.name.trim() && form.address.trim() && categories.length > 0 && !bankPartial;

  const submit = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name.trim(),
        address: form.address.trim(),
        phone: form.phone.trim() || undefined,
        categories,
        description: form.description.trim() || undefined,
        hasShuttle: form.hasShuttle,
        hasParking: form.hasParking,
        monthlyFeeMin: digits(form.monthlyFeeMin),
        monthlyFeeMax: digits(form.monthlyFeeMax),
      };
      const saved = await (editing
        ? api.patch<OwnedAcademy>(`/academies/${editing.id}`, payload)
        : api.post<OwnedAcademy>("/academies", payload));
      if (bankChanged) {
        await api.patch(`/studio/academies/${saved.id}/bank-account`, {
          bankName: bankFields[0],
          bankAccount: bankFields[1],
          bankHolder: bankFields[2],
        });
      }
      return saved;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["studio-invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["my-academies"] });
      void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      onDone(!editing);
    },
  });

  return (
    <div className="space-y-4">
      <Field label="학원 이름">
        <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="예: 해오름 피아노" />
      </Field>
      <Field label="가르치는 분야" hint="여러 개면 쉼표로 나눠 주세요.">
        <Input value={form.categories} onChange={(e) => set({ categories: e.target.value })} placeholder="예: 피아노, 바이올린" />
      </Field>
      <Field label="주소" hint="도로명 주소로 적어 주세요. 위치는 자동으로 찾아요.">
        <Input value={form.address} onChange={(e) => set({ address: e.target.value })} placeholder="예: 서울 서초구 서초대로 123" />
      </Field>
      <Field label="학원 전화번호" optional hint="학부모 결제 안내 페이지에 ‘학원 문의’로 보여요.">
        <Input inputMode="tel" value={form.phone} onChange={(e) => set({ phone: formatPhoneInput(e.target.value) })} placeholder="02-1234-5678" />
      </Field>

      <div className="rounded-xl border border-line p-4">
        <p className="text-sm font-semibold text-text-primary">수강료 입금 계좌</p>
        <p className="mt-0.5 text-xs leading-5 text-text-tertiary">학부모 결제 안내 페이지에 보여요. 수납 화면에서도 고칠 수 있어요.</p>
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="은행" optional>
              <Input value={form.bankName} onChange={(e) => set({ bankName: e.target.value })} placeholder="예: 국민은행" />
            </Field>
            <Field label="예금주" optional>
              <Input value={form.bankHolder} onChange={(e) => set({ bankHolder: e.target.value })} />
            </Field>
          </div>
          <Field label="계좌번호" optional error={bankPartial ? "은행, 계좌번호, 예금주를 모두 적어 주세요." : undefined}>
            <Input inputMode="numeric" value={form.bankAccount} onChange={(e) => set({ bankAccount: e.target.value })} placeholder="숫자와 - 만 입력" />
          </Field>
        </div>
      </div>

      <details className="group rounded-xl bg-surface-muted">
        <summary className="flex h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-medium text-text-secondary">
          더 입력하기 (소개, 수강료 범위, 셔틀)
          <ChevronRight size={16} className="transition-transform group-open:rotate-90" />
        </summary>
        <div className="space-y-4 px-4 pb-4">
          <Field label="소개" optional>
            <Textarea value={form.description} onChange={(e) => set({ description: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="최소 수강료" optional>
              <Input inputMode="numeric" value={form.monthlyFeeMin} onChange={(e) => set({ monthlyFeeMin: e.target.value })} placeholder="150000" />
            </Field>
            <Field label="최대 수강료" optional>
              <Input inputMode="numeric" value={form.monthlyFeeMax} onChange={(e) => set({ monthlyFeeMax: e.target.value })} placeholder="300000" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ["hasShuttle", "셔틀 운영"],
                ["hasParking", "주차 가능"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex h-12 items-center gap-2.5 rounded-xl border border-line bg-surface px-4 text-[15px]">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[var(--color-primary)]"
                  checked={form[key]}
                  onChange={(e) => set({ [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      </details>

      {submit.error instanceof Error ? <Notice tone="danger">{submit.error.message}</Notice> : null}
      <Button size="lg" className="w-full" disabled={!canSubmit || submit.isPending} onClick={() => submit.mutate()}>
        {submit.isPending ? "저장 중…" : editing ? "저장하기" : "학원 등록하기"}
      </Button>
    </div>
  );
}

export default function StudioAcademiesPage() {
  const { mounted, canUseProtectedApi } = useProtectedPage();
  const user = useAuth((state) => state.user);
  const isOperator = isOperatorRole(user?.role);
  const [editing, setEditing] = useState<OwnedAcademy | "new" | null>(null);

  const academies = useQuery({
    queryKey: ["my-academies"],
    queryFn: () => api.get<OwnedAcademy[]>("/academies/mine"),
    enabled: canUseProtectedApi && isOperator,
  });
  const list = academies.data ?? [];
  const isFirst = !academies.isLoading && list.length === 0;

  let body;
  if (!mounted || academies.isLoading) {
    body = <Skeleton className="mt-5 h-40" />;
  } else if (!canUseProtectedApi) {
    body = <LoginRequiredCard />;
  } else if (!isOperator) {
    body = <SwitchToTeacherCard />;
  } else if (isFirst) {
    // 처음 등록은 학원 시작 마법사에서
    body = (
      <Card className="mt-5">
        <p className="text-[15px] font-semibold text-text-primary">아직 등록한 학원이 없어요</p>
        <ButtonLink href="/studio/start" className="mt-3 w-full">
          학원 시작하기
        </ButtonLink>
      </Card>
    );
  } else {
    body = (
      <div className="mt-5 space-y-2">
        {list.map((academy) => (
          <button
            key={academy.id}
            type="button"
            onClick={() => setEditing(academy)}
            className="flex w-full items-center gap-3 rounded-2xl bg-surface p-4 text-left shadow-card hover:bg-surface-muted"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Building2 size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-semibold text-text-primary">{academy.name}</span>
              <span className="mt-0.5 block truncate text-sm text-text-secondary">
                {academy.categories.join(" · ")} · 반 {academy.metrics.classCount}개
              </span>
              <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-text-tertiary">
                <span className="inline-flex items-center gap-1"><MapPin size={12} />{academy.address}</span>
                {academy.phone ? <span className="inline-flex items-center gap-1"><Phone size={12} />{academy.phone}</span> : null}
              </span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="min-h-screen px-4 pb-40">
      <PageHeader
        title={isFirst ? "학원 등록" : "학원 정보"}
        description={isFirst ? "이름, 분야, 주소만 넣으면 바로 시작할 수 있어요." : "학원을 누르면 정보를 고칠 수 있어요."}
        backHref="/studio/account"
        backLabel="계정으로"
      />
      {body}

      {!isFirst && mounted && canUseProtectedApi && isOperator && !academies.isLoading ? (
        <StickyActionBar>
          <ButtonLink size="lg" variant="outline" className="w-full" href="/studio/start?new=1">
            <Plus size={18} /> 학원 하나 더 등록하기
          </ButtonLink>
        </StickyActionBar>
      ) : null}

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "새 학원 등록" : "학원 정보 고치기"}
      >
        {editing ? (
          <AcademyForm
            key={editing === "new" ? "new" : editing.id}
            editing={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </div>
  );
}
