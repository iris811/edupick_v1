import Link from "next/link";
import type { ReactNode } from "react";
import { PublicHeader } from "@/components/navigation/PublicHeader";

export interface LegalSection {
  title: string;
  body: ReactNode;
}

/** 약관·개인정보처리방침 공통 틀. 읽기 쉬운 폭(약 680px)과 조항 목차 */
export function LegalDocument({
  title,
  version,
  intro,
  sections,
}: {
  title: string;
  version: string;
  intro: ReactNode;
  sections: LegalSection[];
}) {
  return (
    <main id="main-content" className="px-4 pb-20 pt-4 sm:px-6">
      <div className="mx-auto max-w-[1180px]">
        <PublicHeader />
      </div>
      <article className="mx-auto mt-8 max-w-[680px]">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">{title}</h1>
        <p className="mt-2 text-sm text-text-tertiary">시행일 {version}</p>
        <div className="mt-5 text-[15px] leading-7 text-text-secondary">{intro}</div>

        <nav aria-label="목차" className="mt-6 rounded-2xl bg-surface p-5 shadow-card">
          <p className="text-sm font-semibold text-text-primary">목차</p>
          <ol className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
            {sections.map((section, index) => (
              <li key={section.title}>
                <a href={`#s${index + 1}`} className="inline-flex min-h-9 items-center text-text-secondary hover:text-primary">
                  {index + 1}. {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {sections.map((section, index) => (
          <section key={section.title} id={`s${index + 1}`} className="mt-8 scroll-mt-6">
            <h2 className="text-lg font-bold text-text-primary">
              {index + 1}. {section.title}
            </h2>
            <div className="legal-body mt-3 space-y-3 text-[15px] leading-7 text-text-secondary">{section.body}</div>
          </section>
        ))}

        <div className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-6 text-sm text-text-tertiary">
          <Link href="/terms" className="hover:text-text-primary">이용약관</Link>
          <Link href="/privacy" className="hover:text-text-primary">개인정보처리방침</Link>
          <Link href="/pricing" className="hover:text-text-primary">요금 안내</Link>
          <Link href="/" className="hover:text-text-primary">에듀픽 홈</Link>
        </div>
      </article>
    </main>
  );
}

/** 조항 안의 목록 */
export function Items({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-5">{children}</ul>;
}
