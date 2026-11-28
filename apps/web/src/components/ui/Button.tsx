"use client";

import Link from "next/link";
import type React from "react";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "kakao";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/** 버튼 모양을 링크 등 다른 요소에도 쓰기 위한 클래스 */
export const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-white hover:bg-primary-strong",
  secondary: "bg-primary-soft text-primary hover:brightness-[0.97]",
  outline: "border border-line bg-surface text-text-primary hover:bg-surface-muted",
  ghost: "bg-transparent text-text-secondary hover:bg-black/5 hover:text-text-primary",
  danger: "bg-danger-soft text-danger hover:brightness-[0.97]",
  kakao: "bg-kakao text-kakao-text hover:brightness-95",
};

/** sm 40px(목록 안), md 48px(기본), lg 56px(하단 고정 강조 버튼) */
export const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-10 gap-1.5 rounded-xl px-3.5 text-sm",
  md: "h-12 gap-2 rounded-xl px-5 text-[15px]",
  lg: "h-14 gap-2 rounded-2xl px-6 text-base",
};

export const buttonBase =
  "inline-flex shrink-0 cursor-pointer select-none items-center justify-center font-semibold disabled:pointer-events-none disabled:opacity-40";

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonBase, buttonVariants[variant], buttonSizes[size], className)}
      {...props}
    />
  )
);
Button.displayName = "Button";

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  "aria-label": string;
}

/** 아이콘만 있는 44×44 버튼. aria-label 필수 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-secondary hover:bg-black/5 hover:text-text-primary disabled:opacity-40",
        className
      )}
      {...props}
    />
  )
);
IconButton.displayName = "IconButton";

interface ButtonLinkProps extends Omit<React.ComponentProps<typeof Link>, "className"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

/** 버튼 모양의 링크(페이지 이동) */
export function ButtonLink({ variant = "primary", size = "md", className, ...props }: ButtonLinkProps) {
  return <Link className={cn(buttonBase, buttonVariants[variant], buttonSizes[size], className)} {...props} />;
}
