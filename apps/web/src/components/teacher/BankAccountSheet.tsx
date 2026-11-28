"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { Notice, Sheet } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { api } from "@/lib/api";
import type { StudioAcademy } from "@/lib/studio";

interface BankAccountSheetProps {
  academy: StudioAcademy;
  open: boolean;
  onClose: () => void;
}

/** 수강료 입금 계좌 입력 시트. 학부모 결제 안내 페이지에 그대로 보인다 */
export function BankAccountSheet({ academy, open, onClose }: BankAccountSheetProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    bankName: academy.bankName ?? "",
    bankAccount: academy.bankAccount ?? "",
    bankHolder: academy.bankHolder ?? "",
  });

  const save = useMutation({
    mutationFn: () => api.patch(`/studio/academies/${academy.id}/bank-account`, form),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      void queryClient.invalidateQueries({ queryKey: ["studio-invoices", academy.id] });
      onClose();
    },
  });

  const ready = form.bankName.trim() && form.bankAccount.trim() && form.bankHolder.trim();

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="수강료 입금 계좌"
      description="학부모가 받는 결제 안내 페이지에 이 계좌가 보여요."
    >
      <div className="space-y-4">
        <Field label="은행">
          <Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="예: 국민은행" />
        </Field>
        <Field label="계좌번호">
          <Input
            inputMode="numeric"
            value={form.bankAccount}
            onChange={(e) => setForm({ ...form, bankAccount: e.target.value })}
            placeholder="숫자와 - 만 입력"
          />
        </Field>
        <Field label="예금주">
          <Input value={form.bankHolder} onChange={(e) => setForm({ ...form, bankHolder: e.target.value })} />
        </Field>
        {save.error instanceof Error ? <Notice tone="danger">{save.error.message}</Notice> : null}
        <Button size="lg" className="w-full" disabled={!ready || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "저장 중…" : "계좌 저장하기"}
        </Button>
      </div>
    </Sheet>
  );
}
