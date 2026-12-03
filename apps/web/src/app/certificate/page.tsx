"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Printer, SearchX } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";

interface Certificate {
  year: number;
  institution: {
    name: string;
    bizNo: string | null;
    address: string;
    phone: string | null;
    representative: string | null;
    kind: "학원" | "체육시설";
  };
  studentName: string;
  parentName: string | null;
  rows: { paidMonth: string; billingMonths: string[]; amount: number }[];
  total: number;
  availableYears: number[];
  issuedAt: string;
}

const won = (amount: number) => amount.toLocaleString("ko-KR");
const bizNoText = (value: string | null) => (value && /^\d{10}$/.test(value) ? `${value.slice(0, 3)}-${value.slice(3, 5)}-${value.slice(5)}` : value ?? "");
const dateText = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
};
const monthText = (month: string) => `${Number(month.slice(5, 7))}월분`;

async function publicGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "불러오지 못했어요.");
  return body as T;
}

/** 표 칸 */
function Th({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <th className={`border border-gray-500 bg-gray-100 px-2 py-1.5 text-center font-medium ${className}`}>{children}</th>;
}
function Td({ children, className = "", colSpan }: { children?: React.ReactNode; className?: string; colSpan?: number }) {
  return (
    <td colSpan={colSpan} className={`border border-gray-500 px-2 py-1.5 ${className}`}>
      {children}
    </td>
  );
}

/**
 * 교육비 납입증명서(연말정산용). 소득세법 시행규칙 별지 제44호서식의 항목에 맞춰 만든다.
 * - 학부모: /certificate?token=…&student=…&year=… (학부모 페이지에서)
 * - 강사: /certificate?academy=…&student=…&year=… (로그인, 학원 관리자·관리자)
 * 주민등록번호·주소는 에듀픽이 갖고 있지 않아 인쇄한 뒤 손으로 적는다.
 */
function CertificateView() {
  const params = useSearchParams();
  const token = params.get("token");
  const academyId = params.get("academy");
  const studentId = params.get("student") ?? "";
  const [year, setYear] = useState(() => Number(params.get("year")) || new Date().getFullYear() - 1);
  const [kind, setKind] = useState<"학원" | "체육시설" | null>(null);

  const certificate = useQuery({
    queryKey: ["certificate", token, academyId, studentId, year],
    queryFn: () =>
      token
        ? publicGet<Certificate>(`/public/family/${encodeURIComponent(token)}/certificate?studentId=${encodeURIComponent(studentId)}&year=${year}`)
        : api.get<Certificate>(`/studio/academies/${academyId}/students/${studentId}/certificate`, { year }),
    enabled: Boolean(studentId && (token || academyId)),
    retry: false,
  });
  const data = certificate.data;
  useEffect(() => {
    if (data && kind === null) setKind(data.institution.kind);
  }, [data, kind]);

  const backHref = token ? `/p/${token}` : "/studio/roster";
  const years = data ? [...new Set([...data.availableYears, year])].sort((a, b) => b - a) : [year];

  return (
    <div className="min-h-screen bg-background print:bg-white">
      {/* 화면용 조작(인쇄하면 안 보인다) */}
      <div className="mx-auto max-w-[800px] px-4 pt-4 print:hidden">
        <a href={backHref} className="inline-flex h-10 items-center gap-1 text-sm font-medium text-text-secondary">
          <ChevronLeft size={18} /> 돌아가기
        </a>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="text-sm text-text-secondary">
            연도
            <Select className="mt-1 w-32" value={String(year)} onChange={(e) => setYear(Number(e.target.value))} aria-label="연도">
              {years.map((item) => (
                <option key={item} value={item}>
                  {item}년
                </option>
              ))}
            </Select>
          </label>
          <label className="text-sm text-text-secondary">
            교육기관 종류
            <Select className="mt-1 w-32" value={kind ?? "학원"} onChange={(e) => setKind(e.target.value as "학원" | "체육시설")} aria-label="교육기관 종류">
              <option value="학원">학원</option>
              <option value="체육시설">체육시설</option>
            </Select>
          </label>
          <Button className="ml-auto" onClick={() => window.print()} disabled={!data}>
            <Printer size={18} /> 인쇄·PDF로 저장
          </Button>
        </div>
        <Notice tone="info" className="mt-3">
          연말정산 교육비 공제는 보통 <b>초등학교 입학 전 아이</b>의 학원·체육시설 수강료(월 단위, 주 1회 이상)만 됩니다. 학원 수강료라도 초등학생 이상은 공제 대상이
          아니에요. 주민등록번호·주소는 인쇄한 뒤 적어 주세요.
        </Notice>
      </div>

      <main id="main-content" className="mx-auto max-w-[800px] px-4 py-6 print:max-w-none print:p-0">
        {certificate.isLoading ? <Skeleton className="h-[900px]" /> : null}
        {certificate.error instanceof Error ? (
          <EmptyState icon={<SearchX size={22} />} title="납입증명서를 만들 수 없어요" description={certificate.error.message} />
        ) : null}
        {data ? (
          <article className="bg-white px-8 py-10 text-[13px] leading-relaxed text-black shadow-card print:px-0 print:py-0 print:shadow-none">
            <p className="text-[11px] text-gray-600">소득세법 시행규칙 [별지 제44호서식] 항목에 따름</p>
            <h1 className="mt-3 text-center text-2xl font-bold tracking-[0.3em]">교육비납입증명서</h1>

            <table className="mt-6 w-full border-collapse">
              <tbody>
                <tr>
                  <Th className="w-24">교육기관</Th>
                  <Td>
                    <div className="grid grid-cols-[6rem_1fr] gap-y-1">
                      <span className="text-gray-600">상호</span>
                      <span>{data.institution.name}</span>
                      <span className="text-gray-600">사업자등록번호</span>
                      <span>{bizNoText(data.institution.bizNo) || " "}</span>
                      <span className="text-gray-600">소재지</span>
                      <span>{data.institution.address}</span>
                      <span className="text-gray-600">대표자</span>
                      <span>{data.institution.representative ?? ""}</span>
                      <span className="text-gray-600">전화번호</span>
                      <span>{data.institution.phone ?? ""}</span>
                    </div>
                  </Td>
                </tr>
                <tr>
                  <Th>신청인</Th>
                  <Td>
                    <div className="grid grid-cols-[6rem_1fr] gap-y-2">
                      <span className="text-gray-600">성명</span>
                      <span>{data.parentName ?? ""}</span>
                      <span className="text-gray-600">주민등록번호</span>
                      <span className="border-b border-dotted border-gray-400">&nbsp;</span>
                      <span className="text-gray-600">주소</span>
                      <span className="border-b border-dotted border-gray-400">&nbsp;</span>
                    </div>
                  </Td>
                </tr>
                <tr>
                  <Th>대상자</Th>
                  <Td>
                    <div className="grid grid-cols-[6rem_1fr] gap-y-2">
                      <span className="text-gray-600">성명</span>
                      <span>{data.studentName}</span>
                      <span className="text-gray-600">주민등록번호</span>
                      <span className="border-b border-dotted border-gray-400">&nbsp;</span>
                      <span className="text-gray-600">신청인과의 관계</span>
                      <span className="border-b border-dotted border-gray-400">&nbsp;</span>
                    </div>
                  </Td>
                </tr>
              </tbody>
            </table>

            <h2 className="mt-6 font-semibold">교육비 부담 명세 ({data.year}년)</h2>
            <table className="mt-2 w-full border-collapse text-center tabular-nums">
              <thead>
                <tr>
                  <Th>납부연월</Th>
                  <Th>종류</Th>
                  <Th>구분</Th>
                  <Th>총교육비(A)</Th>
                  <Th>장학금 등 수혜액(B)</Th>
                  <Th>공제대상 교육비부담액(C=A-B)</Th>
                </tr>
              </thead>
              <tbody>
                {data.rows.length === 0 ? (
                  <tr>
                    <Td colSpan={6} className="py-6 text-gray-600">
                      {data.year}년에 입금 확인한 수강료가 없어요
                    </Td>
                  </tr>
                ) : (
                  data.rows.map((row) => (
                    <tr key={row.paidMonth}>
                      <Td>{row.paidMonth}</Td>
                      <Td>{kind ?? data.institution.kind}</Td>
                      <Td className="text-left">수강료({row.billingMonths.map(monthText).join(", ")})</Td>
                      <Td className="text-right">{won(row.amount)}</Td>
                      <Td className="text-right">0</Td>
                      <Td className="text-right">{won(row.amount)}</Td>
                    </tr>
                  ))
                )}
                <tr className="font-semibold">
                  <Td>합계</Td>
                  <Td />
                  <Td />
                  <Td className="text-right">{won(data.total)}</Td>
                  <Td className="text-right">0</Td>
                  <Td className="text-right">{won(data.total)}</Td>
                </tr>
              </tbody>
            </table>

            <table className="mt-4 w-full border-collapse">
              <tbody>
                <tr>
                  <Th className="w-24">사용목적</Th>
                  <Td>교육비공제 신청용</Td>
                </tr>
              </tbody>
            </table>

            <p className="mt-10 text-center">위와 같이 교육비를 납입하였음을 증명합니다.</p>
            <p className="mt-6 text-center">{dateText(data.issuedAt)}</p>
            <p className="mt-8 text-right">
              교육기관 {data.institution.name} 대표자 {data.institution.representative ?? "      "}
              <span className="ml-3 text-gray-600">(서명 또는 인)</span>
            </p>
            <p className="mt-10 text-[11px] text-gray-600">
              납부연월은 학원이 입금을 확인한 달입니다. 월 수강료만 넣었고 대회비·유니폼비 같은 추가 청구는 넣지 않았습니다. 에듀픽 수납 기록으로 만든 증명서입니다.
            </p>
          </article>
        ) : null}
      </main>
    </div>
  );
}

export default function CertificatePage() {
  return (
    <Suspense fallback={<Skeleton className="m-4 h-[900px]" />}>
      <CertificateView />
    </Suspense>
  );
}
