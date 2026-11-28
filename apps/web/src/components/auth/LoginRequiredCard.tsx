"use client";

import { LogIn } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Layout";

interface LoginRequiredCardProps {
  title?: string;
  description?: string;
}

export function LoginRequiredCard({
  title = "로그인이 필요해요",
  description = "이 화면은 로그인 후 이용할 수 있어요.",
}: LoginRequiredCardProps) {
  return (
    <EmptyState
      icon={<LogIn size={22} />}
      title={title}
      description={description}
      action={<ButtonLink href="/login">로그인하기</ButtonLink>}
    />
  );
}
