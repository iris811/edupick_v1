"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { formatPhone } from "@/lib/studio";
import { formatPhoneInput } from "@/lib/phone";

/**
 * 발송 실패를 보여 주는 곳에서 번호를 바로 고친다(다른 화면으로 보내지 않는다 — 개발 원칙).
 * save는 원생 번호(형제 함께) 또는 대기자 번호를 고치는 API를 부른다.
 */
export function FixPhoneField({
  name,
  phone,
  save,
  onSaved,
}: {
  /** ‘신라온 학부모’처럼 누구 번호인지 */
  name: string;
  phone: string;
  save: (phone: string) => Promise<{ names?: string[] } | unknown>;
  onSaved: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(formatPhone(phone));
  const mutation = useMutation({
    mutationFn: () => save(value.trim()),
    onSuccess: (data) => {
      setEditing(false);
      const names = (data as { names?: string[] } | undefined)?.names ?? [];
      const others = names.length > 1 ? ` · 같은 번호를 쓰던 형제(${names.slice(1).join(", ")})도 함께 바꿨어요` : "";
      onSaved(`${name} 번호를 ${value.trim()}(으)로 고쳤어요${others}`);
    },
  });

  if (!editing) {
    return (
      <span className="flex items-center gap-1.5">
        <span className="tabular-nums">{formatPhone(phone)}</span>
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={`${name} 번호 고치기`}
          className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-primary-soft"
        >
          <Pencil size={13} /> 번호 고치기
        </button>
      </span>
    );
  }
  return (
    <span className="mt-1 block">
      <span className="flex gap-2">
        <Input
          autoFocus
          inputMode="tel"
          aria-label={`${name} 새 번호`}
          className="h-10 flex-1 text-sm"
          value={value}
          onChange={(e) => setValue(formatPhoneInput(e.target.value))}
          onKeyDown={(e) => e.key === "Enter" && mutation.mutate()}
        />
        <Button size="sm" disabled={mutation.isPending || !value.trim()} onClick={() => mutation.mutate()}>
          저장
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
          취소
        </Button>
      </span>
      {mutation.error instanceof Error ? <span className="mt-1 block text-xs text-danger">{mutation.error.message}</span> : null}
    </span>
  );
}
