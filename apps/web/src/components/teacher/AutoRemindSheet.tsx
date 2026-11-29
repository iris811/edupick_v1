"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { Notice, SegmentedTabs, Sheet } from "@/components/ui/Feedback";
import { Field } from "@/components/ui/Field";
import { api } from "@/lib/api";
import type { StudioAcademy } from "@/lib/studio";
import { cn } from "@/lib/utils";

const DAY_OPTIONS = ["1", "3", "7"] as const;
type DayOption = (typeof DAY_OPTIONS)[number];

/** 미납 자동 안내(납부기한이 지난 뒤 다시 안내) 규칙을 한 줄로 설명 */
export function describeAutoRemind(academy: Pick<StudioAcademy, "autoRemindEnabled" | "autoRemindDaysAfterDue" | "autoRemindRepeat">) {
  if (!academy.autoRemindEnabled) return "꺼짐";
  return `납부일 ${academy.autoRemindDaysAfterDue}일 뒤 오전 10시${academy.autoRemindRepeat ? ", 이후 7일마다(최대 3번)" : ", 한 번만"}`;
}

/** 켜고 끄는 스위치. role="switch"로 화면 읽기 프로그램에도 상태를 알린다 */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors", checked ? "bg-primary" : "bg-line")}
    >
      <span className={cn("inline-block h-6 w-6 rounded-full bg-white shadow-card transition-transform", checked ? "translate-x-7" : "translate-x-1")} />
    </button>
  );
}

export function AutoRemindSheet({ academy, open, onClose }: { academy: StudioAcademy; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(academy.autoRemindEnabled);
  const [days, setDays] = useState<DayOption>(String(academy.autoRemindDaysAfterDue) as DayOption);
  const [repeat, setRepeat] = useState(academy.autoRemindRepeat);

  const save = useMutation({
    mutationFn: () =>
      api.patch(`/studio/academies/${academy.id}/auto-remind`, { enabled, daysAfterDue: Number(days), repeatWeekly: repeat }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      onClose();
    },
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="미납 자동 안내"
      description="납부일이 지나도 입금 소식이 없는 학부모에게 ‘입금 확인 부탁’ 안내를 자동으로 한 번 더 보내요. 밤에는 보내지 않아요."
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-4 rounded-xl bg-surface-muted px-4 py-3">
          <div>
            <p className="text-[15px] font-semibold text-text-primary">미납 자동 안내 {enabled ? "켜짐" : "꺼짐"}</p>
            <p className="text-sm text-text-secondary">{enabled ? "정한 날 오전 10시에 보내요" : "지금은 직접 보낼 때만 가요"}</p>
          </div>
          <Switch checked={enabled} onChange={setEnabled} label="미납 자동 안내" />
        </div>

        <div className={cn("space-y-5", !enabled && "pointer-events-none opacity-40")} aria-disabled={!enabled}>
          <Field label="언제 처음 보낼까요?">
            <SegmentedTabs<DayOption>
              ariaLabel="처음 보낼 때"
              value={days}
              onChange={setDays}
              items={DAY_OPTIONS.map((value) => ({ value, label: `납부일 ${value}일 뒤` }))}
            />
          </Field>
          <label className="flex min-h-12 cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={repeat}
              onChange={(e) => setRepeat(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primary)]"
            />
            <span className="text-[15px] leading-6 text-text-primary">
              입금이 없으면 7일마다 다시 보내기
              <span className="block text-sm text-text-secondary">청구서 하나에 최대 3번까지 보내요.</span>
            </span>
          </label>
        </div>

        <Notice tone="info">
          ‘입금했어요’를 누른 학부모와, 최근 3일 안에 직접 다시 안내한 학부모에게는 보내지 않아요.
        </Notice>
        {save.error instanceof Error ? <Notice tone="danger">{save.error.message}</Notice> : null}
        <Button size="lg" className="w-full" disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "저장 중…" : "저장하기"}
        </Button>
      </div>
    </Sheet>
  );
}
