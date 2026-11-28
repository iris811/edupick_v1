"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Printer, RefreshCw } from "lucide-react";
import QRCode from "qrcode";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmSheet, Notice, Sheet } from "@/components/ui/Feedback";
import { Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { type JoinSettings, type StudioAcademy } from "@/lib/studio";

export const joinUrlOf = (code: string) => `${typeof window === "undefined" ? "" : window.location.origin}/join/${code}`;

/** 링크 QR 이미지(data URL) */
export function useQrDataUrl(text: string | null, width = 240) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return setUrl(null);
    let cancelled = false;
    QRCode.toDataURL(text, { width, margin: 1, errorCorrectionLevel: "M" })
      .then((value) => !cancelled && setUrl(value))
      .catch(() => !cancelled && setUrl(null));
    return () => {
      cancelled = true;
    };
  }, [text, width]);
  return url;
}

function Toggle({ label, description, checked, onChange }: { label: string; description?: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3 py-2">
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primary)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-[15px] font-medium text-text-primary">{label}</span>
        {description ? <span className="block text-sm leading-6 text-text-secondary">{description}</span> : null}
      </span>
    </label>
  );
}

/**
 * 공개 대기 신청 링크 설정: 켜기, 신청 받을 타임, 대기 인원 보이기, 카카오 확인, 링크·QR·포스터, 링크 새로 만들기.
 * 학부모는 링크·QR로 들어와 카카오로 확인하고 대기를 신청한다(대기자 C단계).
 */
export function JoinLinkSheet({ academy, open, onClose }: { academy: StudioAcademy; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const queryKey = ["studio-join-settings", academy.id];
  const settings = useQuery({ queryKey, queryFn: () => api.get<JoinSettings>(`/studio/academies/${academy.id}/join-settings`), enabled: open });
  const [draft, setDraft] = useState<JoinSettings | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  useEffect(() => {
    if (settings.data) setDraft(settings.data);
  }, [settings.data]);

  const save = useMutation({
    mutationFn: (body: { regenerate?: boolean; enabled?: boolean }) =>
      api.put<JoinSettings>(`/studio/academies/${academy.id}/join-settings`, {
        enabled: body.enabled ?? draft!.enabled,
        showWaitCount: draft!.showWaitCount,
        requireKakao: draft!.requireKakao,
        openClassIds: draft!.classes.filter((item) => item.joinOpen).map((item) => item.classId),
        regenerate: body.regenerate,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      setDraft(data);
      setConfirmRegenerate(false);
    },
  });

  const current = settings.data;
  const link = current?.enabled && current.code ? joinUrlOf(current.code) : null;
  const qr = useQrDataUrl(link);
  const changed = draft && current && JSON.stringify(draft) !== JSON.stringify(current);

  return (
    <>
      <Sheet open={open && !confirmRegenerate} onClose={onClose} title="대기 신청 링크" description="학부모가 링크나 QR로 직접 대기를 신청해요. 전화로 받아 적을 필요가 없어요.">
        {!draft ? (
          <Skeleton className="h-48" />
        ) : (
          <div className="space-y-4">
            {!current?.enabled ? (
              <Button size="lg" className="w-full" disabled={save.isPending} onClick={() => save.mutate({ enabled: true })}>
                대기 신청 받기 시작
              </Button>
            ) : link ? (
              <div className="rounded-2xl border border-line p-4">
                <div className="flex items-start gap-4">
                  {qr ? <img src={qr} alt="대기 신청 QR 코드" className="h-28 w-28 shrink-0 rounded-lg border border-line" /> : <Skeleton className="h-28 w-28" />}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-success">신청 받는 중</p>
                    <p className="mt-1 break-all text-sm text-text-secondary">{link}</p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-2"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(link);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                        } catch {
                          // 복사가 막힌 브라우저
                        }
                      }}
                    >
                      {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "복사했어요" : "링크 복사"}
                    </Button>
                  </div>
                </div>
                <ButtonLink href="/studio/waitlist/poster" variant="outline" className="mt-3 w-full">
                  <Printer size={18} /> QR 포스터 인쇄(A4)
                </ButtonLink>
                <p className="mt-2 text-xs leading-5 text-text-tertiary">카카오톡 학부모 대화방, 학원 블로그·인스타그램, 입구 포스터에 걸어 두세요.</p>
              </div>
            ) : null}

            <div>
              <p className="mb-1 text-sm font-medium text-text-secondary">신청 받을 타임</p>
              <ul className="divide-y divide-line rounded-xl border border-line px-3">
                {draft.classes.map((item) => (
                  <li key={item.classId}>
                    <label className="flex min-h-12 items-center gap-3">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-[var(--color-primary)]"
                        checked={item.joinOpen}
                        onChange={(e) =>
                          setDraft({ ...draft, classes: draft.classes.map((c) => (c.classId === item.classId ? { ...c, joinOpen: e.target.checked } : c)) })
                        }
                      />
                      <span className="text-[15px] text-text-primary">{item.label}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
            <div className="divide-y divide-line">
              <Toggle
                label="타임별 대기 인원 보여 주기"
                description="신청 화면에 ‘대기 3명’처럼 보여요. 끄면 ‘빈자리 있음/대기 신청’만 보여요."
                checked={draft.showWaitCount}
                onChange={(value) => setDraft({ ...draft, showWaitCount: value })}
              />
              <Toggle
                label="카카오로 확인한 신청만 받기"
                description="장난·중복 신청을 막아요. 카카오 계정 하나로 하루 3번, 대기 10개까지 신청할 수 있어요."
                checked={draft.requireKakao}
                onChange={(value) => setDraft({ ...draft, requireKakao: value })}
              />
            </div>
            {!draft.kakaoAvailable ? (
              <Notice tone="warning">카카오 로그인 연결 전이라 지금은 확인 없이 받아요. 대기자 목록에 ‘카카오 미확인’으로 표시돼요.</Notice>
            ) : null}

            {save.error instanceof Error ? <Notice tone="danger">{save.error.message}</Notice> : null}
            <Button size="lg" className="w-full" disabled={!changed || save.isPending} onClick={() => save.mutate({})}>
              {save.isPending ? "저장 중…" : "설정 저장"}
            </Button>
            {current?.enabled ? (
              <div className="flex gap-2">
                <Button variant="ghost" className="flex-1" disabled={save.isPending} onClick={() => setConfirmRegenerate(true)}>
                  <RefreshCw size={16} /> 링크 새로 만들기
                </Button>
                <Button variant="ghost" className="flex-1 text-danger" disabled={save.isPending} onClick={() => save.mutate({ enabled: false })}>
                  신청 그만 받기
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </Sheet>
      <ConfirmSheet
        open={open && confirmRegenerate}
        tone="danger"
        title="링크를 새로 만들까요?"
        description="예전 링크와 인쇄한 QR 포스터로는 더 이상 신청할 수 없어요. 이미 받은 신청은 그대로예요."
        confirmLabel="새로 만들기"
        busy={save.isPending}
        onClose={() => setConfirmRegenerate(false)}
        onConfirm={() => save.mutate({ regenerate: true })}
      />
    </>
  );
}
