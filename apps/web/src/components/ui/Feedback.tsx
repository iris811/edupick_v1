"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

type NoticeTone = "info" | "success" | "warning" | "danger";

const noticeStyles: Record<NoticeTone, string> = {
  info: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};
const noticeIcons: Record<NoticeTone, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: XCircle,
};

interface NoticeProps {
  tone?: NoticeTone;
  children: ReactNode;
  onClose?: () => void;
  className?: string;
}

/** 화면 안 안내·결과 메시지 */
export function Notice({ tone = "info", children, onClose, className }: NoticeProps) {
  const Icon = noticeIcons[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm leading-6", noticeStyles[tone], className)}
    >
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="-my-1.5 -mr-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full opacity-70 hover:opacity-100"
        >
          <X size={16} />
        </button>
      ) : null}
    </div>
  );
}

export interface ToastMessage {
  tone: NoticeTone;
  text: ReactNode;
  /** 예: 되돌리기 */
  action?: { label: string; onClick: () => void };
}

/**
 * 버튼을 누른 뒤 무슨 일이 일어났는지 화면 아래(할 일 버튼 위)에 바로 보여 준다.
 * 목록 위쪽 안내는 스크롤 때문에 안 보일 수 있어, 누른 결과는 여기로 알린다.
 * 성공은 잠시 뒤 사라지고, 실패·주의는 닫을 때까지 남는다.
 */
export function Toast({ toast, onClose }: { toast: ToastMessage | null; onClose: () => void }) {
  useEffect(() => {
    if (!toast || toast.tone === "danger" || toast.tone === "warning") return;
    const timer = setTimeout(onClose, toast.action ? 8000 : 5000);
    return () => clearTimeout(timer);
  }, [toast, onClose]);
  if (!toast) return null;
  const Icon = noticeIcons[toast.tone];
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(150px+env(safe-area-inset-bottom))] z-[60] px-4 [.studio-shell_&]:lg:bottom-28 [.studio-shell_&]:lg:left-60">
      <div
        role={toast.tone === "danger" ? "alert" : "status"}
        className="sheet-enter pointer-events-auto mx-auto flex max-w-lg items-start gap-2.5 rounded-2xl bg-text-primary px-4 py-3 text-sm leading-6 text-white shadow-sheet"
      >
        <Icon
          size={18}
          aria-hidden="true"
          className={cn(
            "mt-0.5 shrink-0",
            toast.tone === "success" ? "text-success-soft" : toast.tone === "danger" ? "text-danger-soft" : toast.tone === "warning" ? "text-warning-soft" : ""
          )}
        />
        <div className="min-w-0 flex-1">{toast.text}</div>
        {toast.action ? (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              onClose();
            }}
            className="-my-1 shrink-0 rounded-lg px-2 py-1 font-semibold underline underline-offset-4"
          >
            {toast.action.label}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="-my-1.5 -mr-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full opacity-70 hover:opacity-100"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** PC(lg 이상)에서 넓은 창으로(표를 담을 때) */
  wide?: boolean;
}

/** 아래에서 올라오는 시트. 모바일에서 보조 입력·선택에 쓴다 */
export function Sheet({ open, onClose, title, description, children, wide }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center">
      <button type="button" aria-label="닫기" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn("sheet-enter relative max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 shadow-sheet outline-none sm:rounded-3xl sm:pb-5", wide && "lg:max-w-5xl")}
      >
        <div aria-hidden="true" className="mx-auto mb-4 h-1 w-10 rounded-full bg-line sm:hidden" />
        <h2 className="text-lg font-bold text-text-primary">{title}</h2>
        {description ? <div className="mt-1.5 text-sm leading-6 text-text-secondary">{description}</div> : null}
        {children ? <div className="mt-5">{children}</div> : null}
      </div>
    </div>
  );
}

interface ConfirmSheetProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** 지우기·취소·대량 발송 전 확인. 대상과 수를 제목에 쓴다 (예: “미납 3명에게 다시 안내할까요?”) */
export function ConfirmSheet({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "닫기",
  tone = "primary",
  busy,
  onConfirm,
  onClose,
}: ConfirmSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title={title} description={description}>
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onClose}>
          {cancelLabel}
        </Button>
        <Button
          variant={tone === "danger" ? "danger" : "primary"}
          className="flex-[1.4]"
          disabled={busy}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </Sheet>
  );
}

interface SegmentedTabsProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  items: ReadonlyArray<{ value: T; label: string; count?: number }>;
  ariaLabel: string;
}

/** 목록을 상태별로 나누는 탭(숫자 포함) */
export function SegmentedTabs<T extends string>({ value, onChange, items, ariaLabel }: SegmentedTabsProps<T>) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="flex gap-1 rounded-xl bg-[#e8ebee] p-1">
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(item.value)}
            className={cn(
              "flex h-10 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold",
              selected ? "bg-surface text-text-primary shadow-card" : "text-text-secondary"
            )}
          >
            <span className="truncate">{item.label}</span>
            {item.count !== undefined ? (
              <span className={cn("tabular-nums", selected ? "text-primary" : "text-text-tertiary")}>{item.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
