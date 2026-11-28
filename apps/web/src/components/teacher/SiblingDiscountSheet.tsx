"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { Notice, SegmentedTabs, Sheet } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { api } from "@/lib/api";
import type { StudioAcademy } from "@/lib/studio";

type Mode = "NONE" | "AMOUNT" | "PERCENT";

/** 형제 할인: 같은 학부모 번호의 둘째부터 이번 달 청구서에 자동으로 빼 준다 */
export function SiblingDiscountSheet({ academy, open, onClose }: { academy: StudioAcademy; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>(academy.siblingDiscountType ?? "NONE");
  const [value, setValue] = useState(academy.siblingDiscountValue ? String(academy.siblingDiscountValue) : "");
  const number = Number(value.replace(/[^\d]/g, ""));

  const save = useMutation({
    mutationFn: () =>
      api.patch(`/studio/academies/${academy.id}/sibling-discount`, {
        type: mode === "NONE" ? null : mode,
        value: mode === "NONE" ? 0 : number,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      void queryClient.invalidateQueries({ queryKey: ["studio-invoice-preview", academy.id] });
      onClose();
    },
  });

  const invalid = mode !== "NONE" && (!number || (mode === "PERCENT" && number > 100));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="형제 할인"
      description="학부모 휴대폰 번호가 같은 원생 중 먼저 등록한 한 명은 정가, 나머지는 할인해요. 새로 만드는 청구서부터 적용돼요."
    >
      <div className="space-y-4">
        <SegmentedTabs<Mode>
          ariaLabel="형제 할인 방식"
          value={mode}
          onChange={setMode}
          items={[
            { value: "NONE", label: "할인 없음" },
            { value: "AMOUNT", label: "금액" },
            { value: "PERCENT", label: "비율" },
          ]}
        />
        {mode !== "NONE" ? (
          <Field label={mode === "AMOUNT" ? "할인 금액(원)" : "할인율(%)"} hint={mode === "PERCENT" ? "100원 단위로 반올림해요." : undefined}>
            <Input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder={mode === "AMOUNT" ? "예: 20000" : "예: 10"} />
          </Field>
        ) : null}
        {save.error instanceof Error ? <Notice tone="danger">{save.error.message}</Notice> : null}
        <Button size="lg" className="w-full" disabled={invalid || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "저장 중…" : "저장하기"}
        </Button>
      </div>
    </Sheet>
  );
}
