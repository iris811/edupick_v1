"use client";

import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Link2, UserPlus } from "lucide-react";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmSheet, Notice, SegmentedTabs, Sheet, Toast, type ToastMessage } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { FilterChip } from "@/components/ui/FilterChip";
import { Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { type AcademyRole, ROLE_LABEL, shortDate, type StudioAcademy, TITLE_CHOICES } from "@/lib/studio";

interface TeamMember {
  memberId: string | null;
  id: string;
  name: string;
  email: string | null;
  role: AcademyRole;
  /** 직함(원장·실장·강사·직접 쓴 말) */
  title: string | null;
  classIds: string[];
}

interface JoinRequest {
  id: string;
  title: string | null;
  message: string | null;
  createdAt: string;
  name: string | null;
  email: string | null;
}

interface TeamBoard {
  myRole: AcademyRole;
  members: TeamMember[];
  classes: Array<{ id: string; name: string; instructorId: string | null }>;
  invites: Array<{ id: string; role: AcademyRole; url: string; expiresAt: string }>;
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : "요청에 실패했어요.");

function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // 복사가 막힌 브라우저: 링크 글자를 길게 눌러 복사
        }
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "복사했어요" : "링크 복사"}
    </Button>
  );
}

/** 선생님 한 명: 역할 바꾸기, 담당 반 정하기, 내보내기 */
function MemberSheet({
  board,
  member,
  canEditRole,
  busy,
  onClose,
  onSaveClasses,
  onRole,
  onRemove,
  onTransfer,
}: {
  board: TeamBoard;
  member: TeamMember;
  canEditRole: boolean;
  busy: boolean;
  onClose: () => void;
  onSaveClasses: (classIds: string[]) => void;
  onRole: (role: "MANAGER" | "TEACHER") => void;
  onRemove: () => void;
  /** 학원 관리자만: 이 선생님에게 학원 관리자 넘기기 */
  onTransfer?: () => void;
}) {
  const [picked, setPicked] = useState<string[]>(member.classIds);
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((item) => item !== id) : [...picked, id]);
  const ownerOf = (instructorId: string | null) => board.members.find((item) => item.id === instructorId)?.name;
  const moving = board.classes.filter((item) => picked.includes(item.id) && item.instructorId && item.instructorId !== member.id);

  return (
    <Sheet open onClose={onClose} title={`${member.name} 선생님`} description={member.email ?? undefined}>
      <div className="space-y-5">
        {member.role !== "OWNER" && canEditRole ? (
          <Field label="역할">
            <SegmentedTabs<"MANAGER" | "TEACHER">
              ariaLabel="역할"
              value={member.role === "MANAGER" ? "MANAGER" : "TEACHER"}
              onChange={onRole}
              items={[
                { value: "TEACHER", label: "강사(담당 반만)" },
                { value: "MANAGER", label: "관리자(전체)" },
              ]}
            />
          </Field>
        ) : null}
        <div role="group" aria-labelledby="member-classes-label">
          <p id="member-classes-label" className="mb-2 text-sm font-medium text-text-secondary">담당 반</p>
          {board.classes.length === 0 ? (
            <p className="text-sm text-text-secondary">아직 반이 없어요. 반을 먼저 만들어 주세요.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {board.classes.map((item) => (
                <FilterChip key={item.id} selected={picked.includes(item.id)} onClick={() => toggle(item.id)}>
                  {item.name}
                </FilterChip>
              ))}
            </div>
          )}
          <p className="mt-2 text-xs text-text-tertiary">
            {member.role === "TEACHER" ? "강사는 여기서 고른 반의 원생·출결·공지만 봐요." : "학원 관리자·관리자는 모든 반을 봐요. 담당 반은 표시용이에요."}
          </p>
        </div>
        {moving.length > 0 ? (
          <Notice tone="warning">
            반마다 담당은 한 명이에요. {moving.map((item) => `${item.name}(지금 ${ownerOf(item.instructorId) ?? "다른 선생님"})`).join(", ")}은 {member.name} 선생님으로 옮겨요.
          </Notice>
        ) : null}
        <Button size="lg" className="w-full" disabled={busy} onClick={() => onSaveClasses(picked)}>
          담당 반 저장
        </Button>
        {onTransfer ? (
          <Button variant="outline" className="w-full" onClick={onTransfer}>
            {member.name} 선생님에게 학원 관리자 넘기기
          </Button>
        ) : null}
        {member.role !== "OWNER" && member.memberId && canEditRole ? (
          <Button variant="ghost" className="w-full text-danger" onClick={onRemove}>
            이 학원에서 내보내기
          </Button>
        ) : null}
      </div>
    </Sheet>
  );
}

/** 같은 학원이라며 들어온 합류 요청: 권한을 골라 승인하거나 거절 */
function JoinRequests({ academy, isOwner, onDone, onError }: { academy: StudioAcademy; isOwner: boolean; onDone: (text: string) => void; onError: (error: unknown) => void }) {
  const queryClient = useQueryClient();
  const key = ["academy-join-requests", academy.id];
  const list = useQuery({ queryKey: key, queryFn: () => api.get<JoinRequest[]>(`/studio/academies/${academy.id}/join-requests`) });
  const [roles, setRoles] = useState<Record<string, "TEACHER" | "MANAGER">>({});
  const decide = useMutation({
    mutationFn: ({ request, approve }: { request: JoinRequest; approve: boolean }) =>
      api.post(`/studio/join-requests/${request.id}/decision`, { approve, role: roles[request.id] ?? "TEACHER" }),
    onSuccess: (_data, { request, approve }) => {
      void queryClient.invalidateQueries({ queryKey: key });
      onDone(approve ? `${request.name ?? "선생님"}을(를) ${ROLE_LABEL[roles[request.id] ?? "TEACHER"]}(으)로 승인했어요. 이제 이 학원을 함께 써요.` : `${request.name ?? "선생님"}의 합류 요청을 거절했어요.`);
    },
    onError,
  });
  if (!list.data?.length) return null;
  return (
    <Section title={`합류 요청 ${list.data.length}건`}>
      <ul className="space-y-2">
        {list.data.map((request) => (
          <li key={request.id} className="rounded-2xl bg-surface px-4 py-3 shadow-card">
            <p className="text-[15px] font-semibold text-text-primary">
              {request.name ?? "이름 없음"}
              {request.title ? <span className="ml-1.5 text-sm font-normal text-text-secondary">{request.title}</span> : null}
            </p>
            <p className="text-sm text-text-secondary">
              {request.email ?? ""} · {shortDate(request.createdAt)} 요청
            </p>
            {request.message ? <p className="mt-1 text-sm text-text-primary">{request.message}</p> : null}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <FilterChip selected={(roles[request.id] ?? "TEACHER") === "TEACHER"} onClick={() => setRoles({ ...roles, [request.id]: "TEACHER" })}>
                강사로
              </FilterChip>
              {isOwner ? (
                <FilterChip selected={roles[request.id] === "MANAGER"} onClick={() => setRoles({ ...roles, [request.id]: "MANAGER" })}>
                  관리자로
                </FilterChip>
              ) : null}
              <Button size="sm" className="ml-auto" disabled={decide.isPending} onClick={() => decide.mutate({ request, approve: true })}>
                승인
              </Button>
              <Button size="sm" variant="ghost" disabled={decide.isPending} onClick={() => decide.mutate({ request, approve: false })}>
                거절
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** 이 학원에서 내 직함 */
function MyTitle({ academy, current, onSaved, onError }: { academy: StudioAcademy; current: string | null; onSaved: () => void; onError: (error: unknown) => void }) {
  const [open, setOpen] = useState(false);
  const preset = (TITLE_CHOICES as readonly string[]).includes(current ?? "") ? (current as string) : current ? "기타" : "";
  const [choice, setChoice] = useState(preset);
  const [custom, setCustom] = useState(preset === "기타" ? (current ?? "") : "");
  const save = useMutation({
    mutationFn: () => api.put(`/studio/academies/${academy.id}/members/me/title`, { title: choice === "기타" ? custom.trim() : choice }),
    onSuccess: () => {
      setOpen(false);
      onSaved();
    },
    onError,
  });
  return (
    <>
      <p className="mt-4 px-1 text-sm text-text-secondary">
        내 직함: <b className="text-text-primary">{current ?? "정하지 않음"}</b>{" "}
        <button type="button" className="font-medium text-primary" onClick={() => setOpen(true)}>
          바꾸기
        </button>
      </p>
      <Sheet open={open} onClose={() => setOpen(false)} title="내 직함" description="선생님 목록과 기록에 이름 옆에 보여요. 권한(학원 관리자·관리자·강사)은 바뀌지 않아요.">
        <div className="flex flex-wrap gap-1.5">
          {[...TITLE_CHOICES, "기타"].map((item) => (
            <FilterChip key={item} selected={choice === item} onClick={() => setChoice(item)}>
              {item}
            </FilterChip>
          ))}
        </div>
        {choice === "기타" ? <Input className="mt-2" value={custom} maxLength={20} onChange={(e) => setCustom(e.target.value)} placeholder="예: 행정 담당, 코치" aria-label="직함 직접 입력" /> : null}
        <Button size="lg" className="mt-4 w-full" disabled={!choice || (choice === "기타" && !custom.trim()) || save.isPending} onClick={() => save.mutate()}>
          저장
        </Button>
      </Sheet>
    </>
  );
}

function TeamView({ academy }: { academy: StudioAcademy }) {
  const queryClient = useQueryClient();
  const me = useAuth((state) => state.user);
  const queryKey = ["studio-team", academy.id];
  const board = useQuery({ queryKey, queryFn: () => api.get<TeamBoard>(`/studio/academies/${academy.id}/team`) });
  const [inviteRole, setInviteRole] = useState<"TEACHER" | "MANAGER">("TEACHER");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [transferring, setTransferring] = useState<TeamMember | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const closeToast = useCallback(() => setToast(null), []);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
  };
  const onError = (error: unknown) => setToast({ tone: "danger", text: errorText(error) });

  const invite = useMutation({
    mutationFn: () => api.post<{ url: string }>(`/studio/academies/${academy.id}/team-invites`, { role: inviteRole }),
    onSuccess: () => {
      setInviteOpen(false);
      setToast({ tone: "success", text: `${ROLE_LABEL[inviteRole]} 초대 링크를 만들었어요. 아래에서 복사해 선생님께 보내 주세요.` });
      refresh();
    },
    onError,
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`/studio/team-invites/${id}`),
    onSuccess: () => {
      setToast({ tone: "success", text: "초대 링크를 지웠어요. 이제 그 링크로는 들어올 수 없어요." });
      refresh();
    },
    onError,
  });
  const saveClasses = useMutation({
    mutationFn: ({ member, classIds }: { member: TeamMember; classIds: string[] }) =>
      api.put(`/studio/academies/${academy.id}/team/${member.id}/classes`, { classIds }),
    onSuccess: (_data, { member, classIds }) => {
      setEditing(null);
      const names = (board.data?.classes ?? []).filter((item) => classIds.includes(item.id)).map((item) => item.name);
      setToast({ tone: "success", text: names.length ? `${member.name} 선생님 담당 반: ${names.join(", ")}` : `${member.name} 선생님 담당 반을 모두 뺐어요.` });
      refresh();
    },
    onError,
  });
  const changeRole = useMutation({
    mutationFn: ({ member, role }: { member: TeamMember; role: "MANAGER" | "TEACHER" }) => api.patch(`/studio/team-members/${member.memberId}`, { role }),
    onSuccess: (_data, { member, role }) => {
      setEditing(null);
      setToast({ tone: "success", text: `${member.name} 선생님을 ${ROLE_LABEL[role]}(으)로 바꿨어요.` });
      refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (member: TeamMember) => api.delete(`/studio/team-members/${member.memberId}`),
    onSuccess: (_data, member) => {
      setRemoving(null);
      setToast({ tone: "success", text: `${member.name} 선생님을 내보냈어요. 담당하던 반은 ‘담당 없음’이 됐어요.` });
      refresh();
    },
    onError,
  });

  const transfer = useMutation({
    mutationFn: (member: TeamMember) => api.post(`/studio/academies/${academy.id}/transfer-owner`, { userId: member.id }),
    onSuccess: (_data, member) => {
      setTransferring(null);
      setToast({ tone: "success", text: `${member.name} 선생님이 학원 관리자가 됐어요. 나는 관리자로 남아요.` });
      refresh();
    },
    onError,
  });

  if (board.isLoading) return <Skeleton className="mt-5 h-56" />;
  if (board.error) return <Notice tone="danger" className="mt-5">{errorText(board.error)}</Notice>;
  const data = board.data!;
  const isOwner = data.myRole === "OWNER";
  const className = (id: string) => data.classes.find((item) => item.id === id)?.name ?? "";
  const unassigned = data.classes.filter((item) => !item.instructorId);

  return (
    <>
      <Notice tone="info" className="mt-4">
        같은 학원을 여러 선생님이 함께 써요. <b>학원 관리자</b>(한 명)는 학원을 만든 사람으로 선생님 관리와 넘기기를 하고, <b>관리자</b>는 수납을 포함한 같은 화면을, <b>강사</b>는 담당 반의 출결·원생·공지만 봐요. 직함(원장·실장 등)은 권한과 따로 정해요.
      </Notice>

      <JoinRequests academy={academy} isOwner={isOwner} onDone={(text) => { setToast({ tone: "success", text }); refresh(); }} onError={onError} />

      <MyTitle academy={academy} current={data.members.find((member) => member.id === me?.id)?.title ?? null} onSaved={() => { setToast({ tone: "success", text: "내 직함을 바꿨어요." }); refresh(); }} onError={onError} />

      <Section title={`선생님 ${data.members.length}명`}>
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          {data.members.map((member) => (
            <li key={member.id}>
              <button
                type="button"
                onClick={() => setEditing(member)}
                className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-muted"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[15px] font-semibold text-text-primary">
                      {member.name}
                      {member.id === me?.id ? " (나)" : ""}
                    </span>
                    {member.title ? <span className="shrink-0 text-sm text-text-secondary">{member.title}</span> : null}
                    <StatusBadge tone={member.role === "TEACHER" ? "neutral" : "info"}>{ROLE_LABEL[member.role]}</StatusBadge>
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-text-secondary">
                    {member.classIds.length ? `담당 ${member.classIds.map(className).join(", ")}` : member.role === "TEACHER" ? "담당 반 없음 · 눌러서 정하기" : "모든 반"}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-medium text-primary">변경</span>
              </button>
            </li>
          ))}
        </ul>
        {unassigned.length > 0 ? (
          <p className="mt-2 px-1 text-sm text-text-secondary">담당 선생님이 없는 반: {unassigned.map((item) => item.name).join(", ")}</p>
        ) : null}
      </Section>

      <Section title="초대 링크">
        {data.invites.length === 0 ? (
          <p className="rounded-2xl bg-surface px-4 py-5 text-sm text-text-secondary shadow-card">
            열린 초대 링크가 없어요. 링크를 만들어 선생님께 카카오톡으로 보내면, 선생님이 로그인(또는 가입)한 뒤 바로 들어와요.
          </p>
        ) : (
          <ul className="space-y-2">
            {data.invites.map((item) => (
              <li key={item.id} className="rounded-2xl bg-surface px-4 py-3 shadow-card">
                <p className="text-[15px] font-semibold text-text-primary">
                  <Link2 size={15} className="mr-1 inline" aria-hidden="true" />
                  {ROLE_LABEL[item.role]} 초대 · {shortDate(item.expiresAt)}까지 · 한 번만 쓸 수 있어요
                </p>
                <p className="mt-0.5 break-all text-xs text-text-tertiary">{item.url}</p>
                <div className="mt-2 flex gap-2">
                  <CopyLink url={item.url} />
                  <Button size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => revoke.mutate(item.id)}>
                    링크 지우기
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Button className="mt-3 w-full" variant="secondary" onClick={() => setInviteOpen(true)}>
          <UserPlus size={18} /> 선생님 초대 링크 만들기
        </Button>
      </Section>

      <Sheet open={inviteOpen} onClose={() => setInviteOpen(false)} title="선생님 초대" description="링크는 7일 동안, 한 사람만 쓸 수 있어요.">
        <div className="space-y-4">
          <Field label="어떤 역할로 초대할까요?">
            <SegmentedTabs<"TEACHER" | "MANAGER">
              ariaLabel="초대 역할"
              value={inviteRole}
              onChange={setInviteRole}
              items={[
                { value: "TEACHER", label: "강사" },
                ...(isOwner ? [{ value: "MANAGER" as const, label: "관리자" }] : []),
              ]}
            />
          </Field>
          <p className="text-sm leading-6 text-text-secondary">
            {inviteRole === "TEACHER"
              ? "강사는 담당 반의 출결·원생·공지·휴강 알림만 써요. 들어온 뒤 담당 반을 정해 주세요."
              : "관리자는 학원 관리자와 같은 화면(수납 포함)을 써요. 선생님 관리는 강사만 할 수 있어요."}
          </p>
          <Button size="lg" className="w-full" disabled={invite.isPending} onClick={() => invite.mutate()}>
            {invite.isPending ? "만드는 중…" : `${ROLE_LABEL[inviteRole]} 초대 링크 만들기`}
          </Button>
        </div>
      </Sheet>

      {editing ? (
        <MemberSheet
          key={editing.id}
          board={data}
          member={editing}
          canEditRole={editing.role !== "OWNER" && (isOwner || editing.role === "TEACHER") && editing.id !== me?.id}
          busy={saveClasses.isPending || changeRole.isPending}
          onClose={() => setEditing(null)}
          onSaveClasses={(classIds) => saveClasses.mutate({ member: editing, classIds })}
          onRole={(role) => changeRole.mutate({ member: editing, role })}
          onRemove={() => {
            setRemoving(editing);
            setEditing(null);
          }}
          onTransfer={
            isOwner && editing.role !== "OWNER" && editing.memberId
              ? () => {
                  setTransferring(editing);
                  setEditing(null);
                }
              : undefined
          }
        />
      ) : null}
      <ConfirmSheet
        open={removing !== null}
        tone="danger"
        title={`${removing?.name ?? ""} 선생님을 내보낼까요?`}
        description="이 학원 화면을 더 이상 볼 수 없어요. 담당하던 반은 ‘담당 없음’이 돼요. 원생·출결 기록은 그대로 남아요."
        confirmLabel="내보내기"
        busy={remove.isPending}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
      />
      <ConfirmSheet
        open={transferring !== null}
        tone="danger"
        title={`${transferring?.name ?? ""} 선생님에게 학원 관리자를 넘길까요?`}
        description="새 학원 관리자가 선생님 관리(관리자 지정·내보내기)와 학원 관리자 넘기기를 하게 돼요. 나는 관리자로 남아 수납·원생·공지는 그대로 쓸 수 있어요. 되돌리려면 새 학원 관리자가 다시 넘겨 줘야 해요."
        confirmLabel="학원 관리자 넘기기"
        busy={transfer.isPending}
        onClose={() => setTransferring(null)}
        onConfirm={() => transferring && transfer.mutate(transferring)}
      />
      <Toast toast={toast} onClose={closeToast} />
    </>
  );
}

export default function StudioTeamPage() {
  return (
    <StudioPageShell title="선생님" managerOnly backHref="/studio" description="선생님을 초대하고 담당 반을 정해요.">
      {(academy) => <TeamView key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}
