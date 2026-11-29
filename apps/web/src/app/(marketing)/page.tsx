import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  BellRing,
  CircleCheck,
  ClipboardPaste,
  Copy,
  Landmark,
  Megaphone,
  Sparkles,
  WalletCards,
} from "lucide-react";
import {
  PublicHeader,
  type PublicHeaderNavItem,
} from "@/components/navigation/PublicHeader";
import { CharacterSprite } from "@/components/marketing/CharacterSprite";
import { CtaLink } from "@/components/marketing/CtaLink";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import characterTeacher from "../../../images/characters/edupick_character_5.png";
import characterLaptop from "../../../images/characters/edupick_character_8.png";

const navItems = [
  { href: "#features", label: "기능" },
  { href: "#flow", label: "이용 방법" },
  { href: "#faq", label: "자주 묻는 질문" },
  { href: "/parents", label: "학부모 안내" },
] satisfies readonly PublicHeaderNavItem[];

const authItems = [
  { href: "/login", label: "로그인", variant: "ghost" },
  { href: "/signup", label: "회원가입", variant: "outline" },
] as const;

const features = [
  {
    icon: ClipboardPaste,
    label: "원생 명단",
    title: "엑셀 명단을 붙여넣으면 끝",
    description:
      "이름과 학부모 연락처만 있으면 됩니다. 쓰던 엑셀이나 구글시트에서 복사해 한 번에 등록하세요.",
  },
  {
    icon: WalletCards,
    label: "월 수납",
    title: "청구부터 입금 확인까지 한 화면에서",
    description:
      "이달 청구서를 만들고 한 번에 안내를 보냅니다. 학부모가 ‘입금했어요’를 누르면 바로 표시되고, 납부일이 지난 미납은 한 번에 다시 안내합니다.",
  },
  {
    icon: Megaphone,
    label: "공지",
    title: "공지는 학부모 휴대폰으로 바로",
    description:
      "휴강, 준비물, 발표회 안내를 전체 또는 반별로 보냅니다. 형제·자매처럼 연락처가 같으면 한 번만 갑니다.",
  },
] satisfies readonly { icon: LucideIcon; label: string; title: string; description: string }[];

const steps = [
  { title: "원생 등록", description: "이름과 학부모 연락처, 월 수강료를 등록합니다." },
  { title: "청구 안내 발송", description: "이달 청구서를 만들고 버튼 한 번으로 모든 학부모에게 보냅니다." },
  { title: "학부모 입금", description: "학부모는 카카오톡 안내에서 계좌를 복사해 입금하고 ‘입금했어요’를 누릅니다." },
  { title: "입금 확인·미납 안내", description: "통장을 보고 입금 확인을 누릅니다. 납부일이 지난 미납은 한 번에 다시 안내합니다." },
] as const;

const faqs = [
  {
    q: "학부모님도 가입하거나 앱을 깔아야 하나요?",
    a: "아니요. 학부모님은 카카오톡으로 받은 안내의 버튼만 누르면 됩니다. 로그인도 필요 없습니다.",
  },
  {
    q: "카드 결제도 되나요?",
    a: "지금은 계좌이체 안내 방식입니다. 학부모가 입금 후 알려 주고, 선생님이 확인합니다. 카드 결제는 준비하고 있습니다.",
  },
  {
    q: "혼자 가르치는 강사도 쓸 수 있나요?",
    a: "네. 학원 규모와 상관없이 원생 한 명부터 쓸 수 있도록 만들었습니다.",
  },
  {
    q: "학부모 연락처는 안전한가요?",
    a: "학부모에게 가는 결제 안내 링크에는 학원 계좌와 원생 이름만 나옵니다. 연락처는 선생님 화면에서만 보입니다.",
  },
] as const;

/** 학부모가 받는 카카오톡 알림톡과 결제 안내 화면 미리보기 */
function ParentPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[360px]">
      <div className="rounded-3xl bg-kakao-chat p-4 shadow-card">
        <p className="text-center text-xs text-slate-600">오늘 오전 10:02</p>
        <div className="mt-3 overflow-hidden rounded-2xl bg-white text-[13px] leading-6 text-text-primary shadow-sm">
          <p className="bg-[#fee500] px-4 py-2 text-[13px] font-bold text-[#191919]">알림톡 도착</p>
          <div className="p-4 pt-3">
            <p className="font-semibold">[해오름 피아노] 납부 안내</p>
            <p className="mt-1.5 text-text-secondary">
              김하린 학생의 납부 안내예요.
              <br />- 항목: 2026년 12월 수강료
              <br />- 금액: 180,000원
              <br />- 납부기한: 12월 10일
            </p>
            <p className="mt-2 rounded-xl bg-slate-100 py-2 text-center text-xs font-semibold text-text-primary">결제 안내 보기</p>
          </div>
        </div>
      </div>

      <div className="relative -mt-6 ml-8 rounded-3xl border border-line bg-white p-4 shadow-card sm:ml-14">
        <p className="text-center text-xs text-text-secondary">해오름 피아노 · 12월 수강료</p>
        <p className="mt-1 text-center text-2xl font-bold text-text-primary">180,000원</p>
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <Landmark size={14} className="text-primary" />
            <p className="text-xs font-semibold text-text-primary">국민 000-00-0000</p>
          </div>
          <span className="flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs text-text-secondary">
            <Copy size={10} /> 복사
          </span>
        </div>
        <p className="mt-2.5 rounded-full bg-primary py-2 text-center text-xs font-semibold text-white">
          입금했어요
        </p>
      </div>
    </div>
  );
}

export default function TeacherIntroPage() {
  return (
    <main id="main-content" className="relative overflow-hidden px-4 pb-20 pt-4 sm:px-6 sm:pb-24 lg:px-8">
      <div className="mx-auto max-w-[1180px]">
        <PublicHeader navItems={navItems} authItems={authItems} />

        {/* 히어로 */}
        <section className="relative mt-5 overflow-hidden rounded-3xl border border-line bg-primary-soft px-5 py-8 shadow-card sm:px-7 lg:rounded-3xl lg:px-12 lg:py-14">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
          />
          <div className="relative grid gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center">
            <div className="max-w-[580px]">
              <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-xs font-semibold tracking-[0.18em] text-text-secondary shadow-card">
                <Sparkles size={14} className="text-primary" />
                FOR TEACHERS
              </span>
              <h1 className="display-font mt-5 text-[2.35rem] font-bold leading-[1.02] tracking-tight text-text-primary sm:text-[3.3rem] lg:text-[4rem]">
                수강료 안내부터
                <br />
                입금 확인까지,
                <br />
                카카오톡 한 번으로
              </h1>
              <p className="mt-5 max-w-xl text-sm leading-7 text-text-secondary sm:text-base sm:leading-8 lg:text-lg">
                매달 학부모님께 원비 안내하고, 통장 보며 누가 냈는지 맞춰 보고, 미납 연락까지. 에듀픽이 대신 챙겨 드려요.
                학부모님은 가입 없이 카카오톡으로 확인합니다
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <CtaLink href="/signup">
                  지금 시작하기
                  <ArrowRight size={18} />
                </CtaLink>
                <CtaLink href="/login" variant="secondary">
                  로그인
                </CtaLink>
              </div>
              <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-text-secondary sm:text-sm">
                {["학부모 가입 불필요", "엑셀 명단 붙여넣기", "혼자 가르쳐도 OK"].map((item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <CircleCheck size={14} className="text-secondary" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <ParentPreview />
          </div>
        </section>

        {/* 기능 */}
        <section id="features" className="mt-16 scroll-mt-28">
          <div className="max-w-[640px]">
            <p className="text-xs font-semibold tracking-[0.18em] text-text-secondary">FEATURES</p>
            <h2 className="display-font mt-3 text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
              매달 반복되는 일 세 가지만 확실하게
            </h2>
            <p className="mt-4 text-sm leading-7 text-text-secondary sm:text-base sm:leading-8">
              복잡한 학원 관리 프로그램 대신, 가장 손이 많이 가는 원생 연락·수납·공지부터 덜어 드립니다
            </p>
          </div>
          <div className="mt-8 grid gap-4 lg:grid-cols-3">
            {features.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6"
                >
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-surface text-primary shadow-card">
                    <Icon size={22} />
                  </span>
                  <p className="mt-5 text-xs font-semibold tracking-[0.12em] text-primary">{item.label}</p>
                  <h3 className="mt-1.5 text-xl font-semibold tracking-tight text-text-primary">{item.title}</h3>
                  <p className="mt-3 text-sm leading-7 text-text-secondary sm:text-base">{item.description}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* 이용 방법 */}
        <section
          id="flow"
          className="relative mt-16 scroll-mt-28 overflow-hidden rounded-3xl border border-line bg-warning-soft p-5 shadow-card sm:p-7 lg:p-10"
        >
          <div className="relative z-10 max-w-[640px] pr-16 sm:pr-28">
            <p className="text-xs font-semibold tracking-[0.18em] text-text-secondary">HOW IT WORKS</p>
            <h2 className="display-font mt-3 text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
              한 달 수납, 이렇게 끝납니다
            </h2>
          </div>
          <ol className="relative z-10 mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className="rounded-3xl border border-line bg-surface px-4 py-5 shadow-card"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-text-primary text-xs font-semibold text-white">
                  {index + 1}
                </span>
                <p className="mt-3 text-base font-semibold text-text-primary">{step.title}</p>
                <p className="mt-1.5 text-sm leading-6 text-text-secondary">{step.description}</p>
              </li>
            ))}
          </ol>
          <CharacterSprite
            src={characterLaptop}
            className="float-gentle-slow right-[8px] top-[12px] w-[96px] drop-shadow-[0_16px_26px_rgba(120,146,193,0.14)] sm:w-[128px] lg:right-[28px]"
            sizes="(min-width: 1024px) 128px, 24vw"
          />
        </section>

        {/* FAQ */}
        <section id="faq" className="mt-16 scroll-mt-28">
          <p className="text-xs font-semibold tracking-[0.18em] text-text-secondary">FAQ</p>
          <h2 className="display-font mt-3 text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
            자주 묻는 질문
          </h2>
          <div className="mt-7 grid gap-3 lg:grid-cols-2">
            {faqs.map((item) => (
              <article
                key={item.q}
                className="rounded-3xl border border-line bg-surface p-5 shadow-card"
              >
                <p className="flex items-start gap-2 text-base font-semibold text-text-primary">
                  <BellRing size={16} className="mt-1 shrink-0 text-primary" />
                  {item.q}
                </p>
                <p className="mt-2 pl-6 text-sm leading-7 text-text-secondary">{item.a}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 마무리 CTA */}
        <section
          id="start"
          className="relative mt-16 overflow-hidden rounded-3xl bg-text-primary px-5 py-8 text-white shadow-card sm:px-7 lg:rounded-3xl lg:px-10 lg:py-10"
        >
          <div
            aria-hidden="true"
            className="absolute inset-0"
          />
          <div className="relative max-w-[640px] pr-20 sm:pr-32">
            <p className="text-xs font-semibold tracking-[0.18em] text-white/60">START HERE</p>
            <h2 className="display-font mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              이번 달 수강료 안내, 에듀픽으로 보내 보세요
            </h2>
            <p className="mt-4 text-sm leading-7 text-white/72 sm:text-base sm:leading-8">
              가입하고 원생을 등록하면 바로 첫 청구 안내를 보낼 수 있습니다
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <CtaLink href="/signup">
                지금 시작하기
                <ArrowRight size={18} />
              </CtaLink>
              <CtaLink href="/login" variant="secondary" className="border-white/16 bg-white/10 text-white hover:bg-white/16">
                로그인
              </CtaLink>
            </div>
          </div>
          <CharacterSprite
            src={characterTeacher}
            className="float-gentle-delayed bottom-[-36px] right-[-10px] w-[132px] opacity-95 drop-shadow-[0_18px_30px_rgba(24,35,56,0.34)] sm:w-[168px] lg:w-[188px]"
            sizes="(min-width: 1024px) 188px, 30vw"
          />
        </section>
        <SiteFooter />
      </div>
    </main>
  );
}
