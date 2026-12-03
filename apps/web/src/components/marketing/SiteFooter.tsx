import Link from "next/link";
import { COMPANY } from "@/lib/company";

/** 소개 페이지 공통 하단: 약관·개인정보처리방침·사업자 정보 */
export function SiteFooter() {
  return (
    <footer className="mt-12 border-t border-line pt-6 text-sm text-text-tertiary">
      <nav aria-label="하단 메뉴" className="flex flex-wrap gap-x-5 gap-y-1">
        <Link href="/terms" className="inline-flex min-h-10 items-center hover:text-text-primary">이용약관</Link>
        <Link href="/privacy" className="inline-flex min-h-10 items-center font-semibold text-text-secondary hover:text-text-primary">개인정보처리방침</Link>
        <Link href="/pricing" className="inline-flex min-h-10 items-center hover:text-text-primary">요금 안내</Link>
        <Link href="/parents" className="inline-flex min-h-10 items-center hover:text-text-primary">학부모 안내</Link>
      </nav>
      <p className="mt-2 text-xs leading-5">
        {COMPANY.name} · 대표 {COMPANY.ceo} · 사업자등록번호 {COMPANY.bizNo}
        <br />
        {COMPANY.address} · {COMPANY.email}
      </p>
      <p className="mt-2 text-xs">© {COMPANY.serviceName}</p>
    </footer>
  );
}
