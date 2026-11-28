import {
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** 입력칸 공통 모양. 글자 16px(iOS 확대 방지), 높이 48px */
export const inputBase =
  "w-full rounded-xl border border-line bg-surface px-4 text-base text-text-primary placeholder:text-text-tertiary outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:bg-surface-muted disabled:text-text-tertiary";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(inputBase, "h-12", className)} {...props} />
);
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={cn(inputBase, "min-h-32 py-3 leading-6", className)} {...props} />
  )
);
Textarea.displayName = "Textarea";

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <span className="relative block">
      <select ref={ref} className={cn(inputBase, "h-12 appearance-none pr-10", className)} {...props} />
      <ChevronDown
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-text-tertiary"
      />
    </span>
  )
);
Select.displayName = "Select";

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  children: ReactNode;
  className?: string;
}

/** 라벨이 늘 보이는 입력 묶음. placeholder만으로 라벨을 대신하지 않는다 */
export function Field({ label, hint, error, optional, children, className }: FieldProps) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 flex items-center gap-1 text-sm font-medium text-text-secondary">
        {label}
        {optional ? <span className="text-xs font-normal text-text-tertiary">(선택)</span> : null}
      </span>
      {children}
      {error ? (
        <span className="mt-1.5 block text-sm text-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-xs leading-5 text-text-tertiary">{hint}</span>
      ) : null}
    </label>
  );
}
