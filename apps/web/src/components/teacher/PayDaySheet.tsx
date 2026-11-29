"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { Notice, SegmentedTabs, Sheet } from "@/components/ui/Feedback";
import { Field, Select } from "@/components/ui/Field";
import { Switch } from "@/components/teacher/AutoRemindSheet";
import { api } from "@/lib/api";
import { payDayLabel, type PayDayMode, type StudioAcademy } from "@/lib/studio";
import { cn } from "@/lib/utils";

const BEFORE_OPTIONS = ["0", "1", "3"] as const;
type BeforeOption = (typeof BEFORE_OPTIONS)[number];
const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);

/** 납부일 자동 안내를 한 줄로 */
export function describeAutoInvoice(academy: Pick<StudioAcademy, "autoInvoiceEnabled" | "autoInvoiceDaysBefore">) {
  if (!academy.autoInvoiceEnabled) return "꺼짐";
  return academy.autoInvoiceDaysBefore ? `납부일 ${academy.autoInvoiceDaysBefore}일 전 오전 10시` : "납부일 당일 오전 10시";
}

/**
 * 납부일 정하기: 모두 같은 날 / 원생마다 수업 시작일.
 * 납부일 자동 안내를 켜면 원생 납부일에 맞춰 그 달 납부 안내가 저절로 간다(독촉이 아니라 ‘오늘이 납부일이에요’ 안내).
 */
export function PayDaySheet({ academy, open, onClose }: { academy: StudioAcademy; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<PayDayMode>(academy.payDayMode);
  const [day, setDay] = useState(academy.payDay);
  const [auto, setAuto] = useState(academy.autoInvoiceEnabled);
  const [before, setBefore] = useState<BeforeOption>(String(academy.autoInvoiceDaysBefore) as BeforeOption);

  const save = useMutation({
    mutationFn: () => api.patch(`/studio/academies/${academy.id}/pay-day`, { mode, day, autoNotice: auto, daysBefore: Number(before) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      void queryClient.invalidateQueries({ queryKey: ["studio-invoices", academy.id] });
      void queryClient.invalidateQueries({ queryKey: ["studio-invoice-preview", academy.id] });
      onClose();
    },
  });

  return (
    <Sheet open={open} onClose={onClose} title="납부일" description="학부모에게 보내는 납부 안내의 납부일이에요. 원생마다 따로 정할 수도 있어요(원생 정보에서).">
      <div className="space-y-5">
        <Field label="납부일은 어떻게 정하나요?">
          <SegmentedTabs<PayDayMode>
            ariaLabel="납부일 방식"
            value={mode}
            onChange={setMode}
            items={[
              { value: "FIXED", label: "모두 같은 날" },
              { value: "START_DAY", label: "원생마다 시작일" },
            ]}
          />
        </Field>
        {mode === "FIXED" ? (
          <>
            <Field label="매달 며칠?" hint="그 달에 없는 날(예: 31일)이면 말일로 해요.">
              <Select value={String(day)} onChange={(e) => setDay(Number(e.target.value))} aria-label="매달 납부일">
                {DAYS.map((value) => (
                  <option key={value} value={value}>
                    {value === 31 ? "말일" : `${value}일`}
                  </option>
                ))}
              </Select>
            </Field>
            <p className="-mt-2 text-sm leading-6 text-text-secondary">
              달 중간에 시작한 원생은 첫 달만 남은 날만큼 계산하고(일할 계산), 납부일은 수업 시작일이에요. 다음 달부터 {payDayLabel(day)}에 내요.
            </p>
          </>
        ) : (
          <>
            <p className="text-sm leading-6 text-text-secondary">
              원생마다 <b className="text-text-primary">수업 시작일의 날짜</b>가 매달 납부일이에요. 예: 11월 28일 시작 → 매달 28일. 첫 달도 정가로 받아요.
            </p>
            <Field label="시작일이 없는 원생은" hint="예전에 시작일 없이 등록한 원생에게 써요.">
              <Select value={String(day)} onChange={(e) => setDay(Number(e.target.value))} aria-label="시작일 없는 원생 납부일">
                {DAYS.map((value) => (
                  <option key={value} value={value}>
                    {value === 31 ? "매달 말일" : `매달 ${value}일`}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}

        <div className="flex items-center justify-between gap-4 rounded-xl bg-surface-muted px-4 py-3">
          <div>
            <p className="text-[15px] font-semibold text-text-primary">납부일 자동 안내 {auto ? "켜짐" : "꺼짐"}</p>
            <p className="text-sm text-text-secondary">{auto ? "원생 납부일에 맞춰 납부 안내가 저절로 가요" : "지금은 ‘납부 안내 보내기’를 직접 눌러요"}</p>
          </div>
          <Switch checked={auto} onChange={setAuto} label="납부일 자동 안내" />
        </div>
        <div className={cn(!auto && "pointer-events-none opacity-40")} aria-disabled={!auto}>
          <Field label="언제 보낼까요?">
            <SegmentedTabs<BeforeOption>
              ariaLabel="안내 보낼 때"
              value={before}
              onChange={setBefore}
              items={BEFORE_OPTIONS.map((value) => ({ value, label: value === "0" ? "납부일 당일" : `${value}일 전` }))}
            />
          </Field>
        </div>
        <Notice tone="info">
          자동 안내는 그 달 납부 안내를 아직 안 보낸 원생에게만, 오전 10시에 가요. 납부일이 이미 지난 원생(늦게 등록한 원생 등)에게는 저절로 가지 않으니 수납 화면에서 직접 보내 주세요.
        </Notice>
        {save.error instanceof Error ? <Notice tone="danger">{save.error.message}</Notice> : null}
        <Button size="lg" className="w-full" disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "저장 중…" : "저장하기"}
        </Button>
      </div>
    </Sheet>
  );
}
