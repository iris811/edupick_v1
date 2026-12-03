"use client";

import { use, useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, CircleCheck, Copy, Phone, SearchX } from "lucide-react";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { EmptyState, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { formatPhoneInput } from "@/lib/phone";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";
// 카카오 본인 확인은 REST API 키로만 한다(JS 키는 지도용). 없으면 확인 없이 받는다.
const KAKAO_KEY = process.env.NEXT_PUBLIC_KAKAO_REST_API_KEY;

interface JoinPage {
  academy: { name: string; phone: string | null; description: string | null };
  classes: Array<{ classId: string; label: string; ageGroup: string | null; hasOpenSeat: boolean; waitingCount: number | null }>;
  requireKakao: boolean;
  kakaoAvailable: boolean;
  consentVersion: string;
}

interface ApplyResult {
  statusToken: string | null;
  results: Array<{ classId: string; label: string; status: "CREATED" | "ALREADY"; position: number | null }>;
}

interface Draft {
  classIds: string[];
  childName: string;
  birthYear: string;
  parentName: string;
  parentPhone: string;
  note: string;
  agree: boolean;
}

const emptyDraft: Draft = { classIds: [], childName: "", birthYear: "", parentName: "", parentPhone: "", note: "", agree: false };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers: { "Content-Type": "application/json" } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "요청에 실패했어요.");
  return body as T;
}

const draftKey = (code: string) => `edupick.join.${code}`;
const tokenKey = (code: string) => `edupick.join.${code}.kakao`;
const readSession = <T,>(key: string): T | null => {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

/**
 * 학부모 대기 신청(학원 링크·QR). 로그인·앱 설치 없음.
 * 카카오 확인이 필요한 학원이면 ‘카카오로 확인’ 뒤에 신청한다(에듀픽 회원 가입은 하지 않는다).
 */
export default function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const page = useQuery({ queryKey: ["public-join", code], queryFn: () => request<JoinPage>(`/public/join/${encodeURIComponent(code)}`), retry: false });
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [website, setWebsite] = useState("");
  const [kakao, setKakao] = useState<{ token: string; nickname: string | null; at: number } | null>(null);
  const [copied, setCopied] = useState(false);

  // 카카오 확인에서 돌아오면 적어 둔 내용과 확인 토큰을 되살린다
  useEffect(() => {
    const saved = readSession<Draft>(draftKey(code));
    if (saved) setDraft(saved);
    const verified = readSession<{ token: string; nickname: string | null; at: number }>(tokenKey(code));
    if (verified && Date.now() - verified.at < 25 * 60 * 1000) setKakao(verified);
  }, [code]);

  const apply = useMutation({
    mutationFn: () =>
      request<ApplyResult>(`/public/join/${encodeURIComponent(code)}/apply`, {
        method: "POST",
        body: JSON.stringify({
          applicantToken: kakao?.token,
          classIds: draft.classIds,
          childName: draft.childName.trim(),
          birthYear: draft.birthYear ? Number(draft.birthYear) : undefined,
          parentName: draft.parentName.trim(),
          parentPhone: draft.parentPhone.trim(),
          note: draft.note.trim() || undefined,
          agree: draft.agree,
          website,
        }),
      }),
    onSuccess: () => {
      try {
        window.sessionStorage.removeItem(draftKey(code));
        window.sessionStorage.removeItem(tokenKey(code));
      } catch {
        // 무시
      }
    },
  });

  const data = page.data;
  const kakaoUsable = Boolean(data?.kakaoAvailable && KAKAO_KEY);
  const needsKakao = Boolean(data?.requireKakao && kakaoUsable && !kakao);
  const filled = draft.classIds.length > 0 && draft.childName.trim() && draft.parentName.trim() && draft.parentPhone.trim() && draft.agree;

  const startKakao = () => {
    try {
      window.sessionStorage.setItem(draftKey(code), JSON.stringify(draft));
    } catch {
      // 저장이 막히면 돌아와서 다시 적어야 한다
    }
    const url = new URL("https://kauth.kakao.com/oauth/authorize");
    url.searchParams.set("client_id", KAKAO_KEY!);
    url.searchParams.set("redirect_uri", `${window.location.origin}/join/kakao`);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", code);
    window.location.href = url.toString();
  };

  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const result = apply.data;

  if (result) {
    const statusUrl = result.statusToken ? `${window.location.origin}/waitlist/${result.statusToken}` : null;
    return (
      <main id="main-content" className="mx-auto min-h-screen max-w-lg px-4 pb-12 pt-8">
        <p className="text-sm font-semibold text-text-secondary">{data?.academy.name}</p>
        <Card className="mt-3 flex items-start gap-3">
          <CircleCheck size={28} className="shrink-0 text-success" />
          <div>
            <h1 className="text-lg font-bold text-text-primary">{draft.childName} 학생 대기 신청이 접수됐어요</h1>
            <p className="mt-1 text-sm leading-6 text-text-secondary">자리가 생기면 순서대로 카카오톡으로 알려 드려요.</p>
          </div>
        </Card>
        <ul className="mt-3 space-y-2">
          {result.results.map((item) => (
            <li key={item.classId} className="flex items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 shadow-card">
              <span className="text-[15px] font-semibold text-text-primary">{item.label}</span>
              <span className="text-sm text-text-secondary">
                {item.status === "ALREADY" ? "이미 대기 중 · " : ""}
                {item.position ? `대기 ${item.position}번째` : "접수"}
              </span>
            </li>
          ))}
        </ul>
        {statusUrl ? (
          <Card className="mt-3">
            <p className="text-base font-semibold text-text-primary">내 대기 확인 링크</p>
            <p className="mt-1 text-sm leading-6 text-text-secondary">이 링크에서 순번을 보고 대기를 취소할 수 있어요. 꼭 저장해 두세요.</p>
            <p className="mt-2 break-all rounded-xl bg-surface-muted px-3 py-2 text-sm text-text-secondary">{statusUrl}</p>
            <Button
              variant="secondary"
              className="mt-2 w-full"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(statusUrl);
                  setCopied(true);
                } catch {
                  // 길게 눌러 복사
                }
              }}
            >
              {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? "복사했어요" : "링크 복사"}
            </Button>
          </Card>
        ) : null}
      </main>
    );
  }

  return (
    <main id="main-content" className="mx-auto min-h-screen max-w-lg px-4 pb-40 pt-8">
      {page.isLoading ? <Skeleton className="h-64" /> : null}
      {page.error ? (
        <EmptyState icon={<SearchX size={22} />} title="대기 신청을 받지 않는 링크예요" description="링크가 바뀌었을 수 있어요. 학원에 문의해 주세요." />
      ) : null}
      {data ? (
        <>
          <p className="text-sm font-semibold text-text-secondary">{data.academy.name}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">수업 대기 신청</h1>
          <p className="mt-2 text-sm leading-6 text-text-secondary">원하는 타임을 고르고 신청하면, 자리가 생길 때 순서대로 카카오톡으로 알려 드려요.</p>

          <section className="mt-5">
            <p className="mb-1.5 text-sm font-medium text-text-secondary">원하는 타임(여러 개 고를 수 있어요)</p>
            <ul className="space-y-2">
              {data.classes.map((item) => {
                const checked = draft.classIds.includes(item.classId);
                return (
                  <li key={item.classId}>
                    <label className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 ${checked ? "border-primary bg-primary-soft" : "border-line bg-surface"}`}>
                      <input
                        type="checkbox"
                        className="h-5 w-5 shrink-0 accent-[var(--color-primary)]"
                        checked={checked}
                        onChange={(e) =>
                          set({ classIds: e.target.checked ? [...draft.classIds, item.classId] : draft.classIds.filter((id) => id !== item.classId) })
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold text-text-primary">{item.label}</span>
                        {item.ageGroup ? <span className="block text-xs text-text-tertiary">{item.ageGroup}</span> : null}
                      </span>
                      {item.hasOpenSeat ? (
                        <StatusBadge tone="success">빈자리 있음</StatusBadge>
                      ) : item.waitingCount != null ? (
                        <StatusBadge tone="neutral">대기 {item.waitingCount}명</StatusBadge>
                      ) : (
                        <StatusBadge tone="neutral">대기 신청</StatusBadge>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
            {data.classes.some((item) => item.hasOpenSeat) ? (
              <p className="mt-2 text-xs leading-5 text-text-tertiary">‘빈자리 있음’ 타임은 신청하면 학원에서 먼저 연락드려요.</p>
            ) : null}
          </section>

          <section className="mt-5 space-y-4">
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <Field label="아이 이름">
                <Input value={draft.childName} maxLength={40} onChange={(e) => set({ childName: e.target.value })} placeholder="김하린" />
              </Field>
              <Field label="출생연도" optional>
                <Input inputMode="numeric" className="w-28" maxLength={4} value={draft.birthYear} onChange={(e) => set({ birthYear: e.target.value.replace(/[^\d]/g, "") })} placeholder="2019" />
              </Field>
            </div>
            <Field label="보호자 이름">
              <Input value={draft.parentName} maxLength={40} onChange={(e) => set({ parentName: e.target.value })} placeholder="김지은" />
            </Field>
            <Field label="보호자 휴대폰" hint="빈자리 안내를 이 번호의 카카오톡으로 보내요.">
              <Input inputMode="tel" value={draft.parentPhone} onChange={(e) => set({ parentPhone: formatPhoneInput(e.target.value) })} placeholder="숫자만 입력 (01012345678)" />
            </Field>
            <Field label="학원에 남길 말" optional>
              <Input value={draft.note} maxLength={200} onChange={(e) => set({ note: e.target.value })} placeholder="예: 화요일만 가능해요" />
            </Field>
            {/* 봇 막기: 사람에게는 보이지 않는 칸 */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>
                웹사이트
                <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </label>
            </div>
          </section>

          <section className="mt-5 rounded-2xl border border-line bg-surface p-4">
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primary)]" checked={draft.agree} onChange={(e) => set({ agree: e.target.checked })} />
              <span className="text-[15px] font-semibold text-text-primary">(필수) 개인정보 수집·이용에 동의해요</span>
            </label>
            <ul className="mt-2 space-y-1 pl-8 text-xs leading-5 text-text-secondary">
              <li>· 수집하는 곳: {data.academy.name}(에듀픽은 학원의 위탁을 받아 처리해요)</li>
              <li>· 항목: 아이 이름·출생연도, 보호자 이름·휴대폰, 원하는 타임, 남긴 말, 카카오 회원번호(카카오로 확인한 경우)</li>
              <li>· 목적: 대기 순번 관리와 빈자리 안내</li>
              <li>· 보관: 대기하는 동안. 등록되거나 대기를 취소하면 6개월 뒤 지워요</li>
              <li>· 동의하지 않으면 링크로 신청할 수 없어요. 학원에 전화로 문의할 수 있어요</li>
              <li className="text-text-tertiary">동의 문구 버전 {data.consentVersion} · <a href="/privacy" className="underline">개인정보처리방침</a></li>
            </ul>
          </section>

          {kakao ? (
            <Notice tone="success" className="mt-3">
              카카오로 확인했어요{kakao.nickname ? ` (${kakao.nickname})` : ""}. 이제 신청할 수 있어요.
            </Notice>
          ) : null}
          {data.requireKakao && !kakaoUsable ? (
            <Notice tone="warning" className="mt-3">지금은 카카오 확인을 쓸 수 없어요. 학원에 전화로 문의해 주세요.</Notice>
          ) : null}
          {apply.error instanceof Error ? (
            <Notice tone="danger" className="mt-3">
              {apply.error.message}
            </Notice>
          ) : null}

          {data.academy.phone ? (
            <a href={`tel:${data.academy.phone}`} className="mt-6 flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-medium text-text-secondary hover:bg-black/5">
              <Phone size={16} /> 학원에 전화하기 {data.academy.phone}
            </a>
          ) : null}

          <StickyActionBar aboveTabBar={false}>
            {needsKakao ? (
              <Button size="lg" variant="kakao" className="w-full" disabled={!filled} onClick={startKakao}>
                {filled ? "카카오로 확인하고 신청하기" : "타임 고르고 정보를 적어 주세요"}
              </Button>
            ) : (
              <Button size="lg" className="w-full" disabled={!filled || apply.isPending || (data.requireKakao && !kakaoUsable && !kakao)} onClick={() => apply.mutate()}>
                {apply.isPending ? "신청하는 중…" : filled ? `${draft.classIds.length}개 타임 대기 신청하기` : "타임 고르고 정보를 적어 주세요"}
              </Button>
            )}
          </StickyActionBar>
        </>
      ) : null}
    </main>
  );
}
