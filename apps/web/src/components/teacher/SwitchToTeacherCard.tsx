"use client";

import { useMutation } from "@tanstack/react-query";
import { UserRoundCog } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** 학부모 역할로 가입된 계정이 강사 화면에 들어왔을 때 보여 주는 안내. 버튼 한 번으로 강사 계정으로 바꾼다. */
export function SwitchToTeacherCard() {
  const setUser = useAuth((state) => state.setUser);
  const switchRole = useMutation({
    mutationFn: () => api.patch<Parameters<typeof setUser>[0]>("/users/me/role", { role: "INSTRUCTOR" }),
    onSuccess: (user) => setUser(user),
  });

  return (
    <EmptyState
      className="mt-5"
      icon={<UserRoundCog size={22} />}
      title="강사 계정으로 바꾸면 쓸 수 있어요"
      description={
        <>
          지금 계정은 학부모 계정으로 가입되어 있어요.
          {switchRole.error instanceof Error ? (
            <span className="mt-2 block text-danger">{switchRole.error.message}</span>
          ) : null}
        </>
      }
      action={
        <Button disabled={switchRole.isPending} onClick={() => switchRole.mutate()}>
          {switchRole.isPending ? "바꾸는 중…" : "강사 계정으로 바꾸기"}
        </Button>
      }
    />
  );
}
