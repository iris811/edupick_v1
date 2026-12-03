"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Notice, Sheet } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { api } from "@/lib/api";
import { currentMonth } from "@/lib/studio";

/** 원생 목록 엑셀(학원 관리자·관리자) */
export function StudentsExcelButton({ academyId }: { academyId: string }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={state === "busy"}
      onClick={async () => {
        setState("busy");
        try {
          await api.download(`/studio/academies/${academyId}/export/students`, undefined, "원생.xlsx");
          setState("idle");
        } catch {
          setState("error");
        }
      }}
    >
      <Download size={16} />
      {state === "busy" ? "만드는 중…" : state === "error" ? "다시 시도" : "엑셀로 내려받기"}
    </Button>
  );
}

/** 수납 내역 엑셀: 청구 월 기간을 골라 내려받는다(달별 요약 시트 포함) */
export function InvoicesExcelButton({ academyId }: { academyId: string }) {
  const [open, setOpen] = useState(false);
  const month = currentMonth();
  const [from, setFrom] = useState(`${month.slice(0, 4)}-01`);
  const [to, setTo] = useState(month);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.download(`/studio/academies/${academyId}/export/invoices`, { from, to }, "수납.xlsx");
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "내려받지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Download size={16} /> 엑셀로 내려받기
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="수납 내역 엑셀">
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">청구 월 기준으로 월 수강료와 추가 청구를 모두 담아요. 달별 요약 시트도 함께 들어가요.</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="시작 달">
              <Input type="month" aria-label="시작 달" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="끝 달">
              <Input type="month" aria-label="끝 달" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button size="lg" className="w-full" disabled={busy || !from || !to || from > to} onClick={download}>
            <Download size={18} /> {busy ? "만드는 중…" : "내려받기"}
          </Button>
        </div>
      </Sheet>
    </>
  );
}
