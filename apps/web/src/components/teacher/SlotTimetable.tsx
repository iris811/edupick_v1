"use client";

import { useState } from "react";
import { StatusBadge } from "@/components/ui/Badge";
import { type DayOfWeek, type SeatSlot } from "@/lib/studio";
import { cn } from "@/lib/utils";

const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const DAY_LABEL: Record<DayOfWeek, string> = { MON: "월", TUE: "화", WED: "수", THU: "목", FRI: "금", SAT: "토", SUN: "일" };

interface Cell {
  slot: SeatSlot;
  day: DayOfWeek;
  start: string;
  end: string;
}

function todayDow(): DayOfWeek {
  const index = new Date(Date.now() + 9 * 3600_000).getUTCDay();
  return (["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const)[index];
}

/** 칸 하나의 상태: 안내 중 > 빈자리 > 정원 마감 */
function cellTone(slot: SeatSlot) {
  if (slot.offer) return "offer";
  if (slot.openSeats > 0) return "open";
  if (slot.activeCount + slot.acceptedPending >= slot.capacity) return "full";
  return "normal";
}

function Badges({ slot }: { slot: SeatSlot }) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1">
      {slot.offer ? (
        <StatusBadge tone="info">{slot.offer.mode === "SEQUENTIAL" ? "순번 안내 중" : "안내 중"}</StatusBadge>
      ) : slot.openSeats > 0 ? (
        <StatusBadge tone="success">빈 {slot.openSeats}</StatusBadge>
      ) : null}
      {slot.waitingCount > 0 ? <StatusBadge tone="neutral">대기 {slot.waitingCount}</StatusBadge> : null}
      {slot.newApplications > 0 ? <StatusBadge tone="info">새 신청 {slot.newApplications}</StatusBadge> : null}
      {slot.acceptedPending > 0 ? <StatusBadge tone="warning">수락 {slot.acceptedPending}</StatusBadge> : null}
    </span>
  );
}

/** 표 칸용 짧은 상태 한 줄(배지 대신 글자, 좁은 칸에서도 넘치지 않게) */
function CompactStatus({ slot }: { slot: SeatSlot }) {
  const parts: Array<{ text: string; className: string }> = [];
  if (slot.offer) parts.push({ text: slot.offer.mode === "SEQUENTIAL" ? "순번 안내 중" : "안내 중", className: "text-primary" });
  else if (slot.openSeats > 0) parts.push({ text: `빈 ${slot.openSeats}`, className: "text-success" });
  if (slot.waitingCount > 0) parts.push({ text: `대기 ${slot.waitingCount}`, className: "text-text-secondary" });
  if (slot.newApplications > 0) parts.push({ text: `새 신청 ${slot.newApplications}`, className: "text-primary" });
  if (slot.acceptedPending > 0) parts.push({ text: `수락 ${slot.acceptedPending}`, className: "text-warning" });
  if (parts.length === 0) return null;
  return (
    <span className="mt-0.5 block text-[11px] font-semibold leading-4">
      {parts.map((part) => (
        <span key={part.text} className={cn("block", part.className)}>
          {part.text}
        </span>
      ))}
    </span>
  );
}

/**
 * 요일×시간 타임표. 화·목처럼 여러 요일에 걸친 반은 요일마다 같은 반으로 나온다(원생이 같아 숫자도 같다).
 * 휴대폰: 요일 7칸 버튼으로 하루씩(가로 스크롤 없음, 오늘부터), 640px 이상: 한 주 요일×시작 시간 표(칸은 이름·인원·상태 한 줄로 작게).
 */
export function SlotTimetable({ slots, onSelect }: { slots: SeatSlot[]; onSelect: (classId: string) => void }) {
  const cells: Cell[] = slots.flatMap((slot) =>
    slot.schedules.map((schedule) => ({ slot, day: schedule.dayOfWeek, start: schedule.startTime, end: schedule.endTime })),
  );
  const days = DAYS.filter((day) => cells.some((cell) => cell.day === day));
  const today = todayDow();
  const [day, setDay] = useState<DayOfWeek>(days.includes(today) ? today : days[0] ?? "MON");
  const starts = [...new Set(cells.map((cell) => cell.start))].sort();
  const noSchedule = slots.filter((slot) => slot.schedules.length === 0);

  if (cells.length === 0) {
    return <p className="rounded-2xl bg-surface px-4 py-6 text-center text-sm text-text-secondary shadow-card">반에 요일·시간을 넣으면 타임표로 볼 수 있어요.</p>;
  }

  const toneClass = (slot: SeatSlot) =>
    ({
      offer: "border-primary/40 bg-primary-soft",
      open: "border-success/40 bg-success-soft",
      full: "border-line bg-surface-muted",
      normal: "border-line bg-surface",
    })[cellTone(slot)];

  const dayCells = cells.filter((cell) => cell.day === day).sort((a, b) => a.start.localeCompare(b.start));

  return (
    <div>
      {/* 휴대폰: 요일 고르기 + 그날 타임 */}
      <div className="sm:hidden">
        <div role="tablist" aria-label="요일" className="grid grid-cols-7 gap-1 rounded-xl bg-[#e8ebee] p-1">
          {DAYS.map((item) => {
            const has = days.includes(item);
            const open = cells.some((cell) => cell.day === item && cell.slot.openSeats > 0);
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={day === item}
                disabled={!has}
                onClick={() => setDay(item)}
                className={cn(
                  "relative h-11 rounded-lg text-sm font-semibold",
                  day === item ? "bg-surface text-text-primary shadow-sm" : has ? "text-text-secondary" : "text-text-tertiary/50",
                )}
              >
                {DAY_LABEL[item]}
                {item === today ? <span className="block text-[10px] font-medium leading-none text-primary">오늘</span> : null}
                {open ? <span aria-label="빈자리 있음" className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-success" /> : null}
              </button>
            );
          })}
        </div>
        <ul className="mt-3 space-y-2">
          {dayCells.map((cell) => (
            <li key={`${cell.slot.classId}-${cell.start}`}>
              <button
                type="button"
                onClick={() => onSelect(cell.slot.classId)}
                className={cn("flex min-h-16 w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left", toneClass(cell.slot))}
              >
                <span className="w-14 shrink-0 text-sm font-semibold tabular-nums text-text-primary">
                  {cell.start}
                  <span className="block text-xs font-normal text-text-tertiary">~{cell.end}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[15px] font-semibold text-text-primary">{cell.slot.name}</span>
                    <span className="shrink-0 text-sm tabular-nums text-text-secondary">
                      {cell.slot.activeCount}/{cell.slot.capacity}명
                    </span>
                  </span>
                  <Badges slot={cell.slot} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* 넓은 화면: 요일×시간 표 */}
      <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface sm:block">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="bg-surface-muted text-sm text-text-secondary">
              <th scope="col" className="w-14 whitespace-nowrap px-2 py-2 text-xs font-medium">시간</th>
              {days.map((item) => (
                <th key={item} scope="col" className={cn("px-1 py-2 text-center font-semibold", item === today && "text-primary")}>
                  {DAY_LABEL[item]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {starts.map((start) => (
              <tr key={start} className="border-t border-line align-top">
                <th scope="row" className="whitespace-nowrap px-2 py-2 text-xs font-semibold tabular-nums text-text-primary">
                  {start}
                </th>
                {days.map((item) => {
                  const here = cells.filter((cell) => cell.day === item && cell.start === start);
                  return (
                    <td key={item} className="px-0.5 py-1">
                      <div className="space-y-1.5">
                        {here.map((cell) => (
                          <button
                            key={cell.slot.classId}
                            type="button"
                            onClick={() => onSelect(cell.slot.classId)}
                            className={cn("block w-full rounded-lg border px-1.5 py-1.5 text-left hover:shadow-card", toneClass(cell.slot))}
                          >
                            <span className="block break-keep text-xs font-semibold leading-4 text-text-primary">{cell.slot.name}</span>
                            <span className="block text-xs tabular-nums text-text-secondary">
                              {cell.slot.activeCount}/{cell.slot.capacity}명
                            </span>
                            <CompactStatus slot={cell.slot} />
                          </button>
                        ))}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {noSchedule.length > 0 ? (
        <p className="mt-2 px-1 text-xs text-text-tertiary">
          시간표가 없는 반: {noSchedule.map((slot) => slot.name).join(", ")} (목록에서 볼 수 있어요)
        </p>
      ) : null}
    </div>
  );
}
