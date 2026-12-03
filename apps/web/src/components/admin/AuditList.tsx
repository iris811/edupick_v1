import Link from "next/link";
import { EmptyState } from "@/components/ui/Layout";
import { AUDIT_ACTION_LABEL, dateOnly, dateTime } from "@/lib/admin";

export interface AuditRow {
  id: string;
  adminEmail: string;
  action: string;
  academyId?: string | null;
  targetType: string | null;
  reason: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
}

export const FIELD_LABEL: Record<string, string> = {
  name: "이름",
  phone: "전화",
  address: "주소",
  bankName: "은행",
  bankAccount: "계좌",
  bankHolder: "예금주",
  status: "상태",
  isDemo: "체험 학원",
  plan: "요금제",
  parentPhone: "학부모 번호",
  monthlyFee: "수강료",
  startDate: "시작일",
  reply: "답변",
};

const show = (value: unknown) => (value === null || value === undefined || value === "" ? "(비어 있음)" : typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) ? dateOnly(value) : String(value));

/** 운영자 수정 기록(전·후). 학원 상세와 ‘작업 기록’ 화면이 같이 쓴다 */
export function AuditList({ rows, empty, showAcademy }: { rows: AuditRow[]; empty: string; showAcademy?: boolean }) {
  if (rows.length === 0) return <EmptyState className="mt-5" title={empty} />;
  return (
    <ul className="mt-4 divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
      {rows.map((row) => (
        <li key={row.id} className="px-4 py-3 text-sm">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-text-primary">{AUDIT_ACTION_LABEL[row.action] ?? row.action}</span>
            <span className="text-text-tertiary">
              {row.adminEmail} · {dateTime(row.createdAt)}
            </span>
            {showAcademy && row.academyId ? (
              <Link href={`/admin/academies/${row.academyId}`} className="text-primary">
                학원 보기
              </Link>
            ) : null}
          </span>
          {row.reason ? <span className="mt-0.5 block text-text-secondary">이유: {row.reason}</span> : null}
          {row.after && Object.keys(row.after).length ? (
            <ul className="mt-1 space-y-0.5">
              {Object.keys(row.after).map((key) => (
                <li key={key} className="text-xs text-text-secondary">
                  {FIELD_LABEL[key] ?? key}: <span className="line-through">{show(row.before?.[key])}</span> → <span className="font-medium text-text-primary">{show(row.after?.[key])}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

