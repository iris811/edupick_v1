import type { Metadata } from "next";
import Link from "next/link";
import { Items, LegalDocument, type LegalSection } from "@/components/marketing/LegalDocument";
import { PaymentRules, PriceTable } from "@/components/marketing/PriceTable";
import { COMPANY } from "@/lib/company";

export const metadata: Metadata = { title: "요금 안내 - 에듀픽" };

/** 요금 시행일. 요금·환불 기준을 바꾸면 날짜를 올리고, 바꾸기 30일 전에 학원에 알린다(이용약관 ‘이용 요금’) */
const PRICING_VERSION = "2026-12-03";

const sections: LegalSection[] = [
  { title: "요금제", body: <PriceTable /> },
  { title: "청구와 납부", body: <PaymentRules /> },
  {
    title: "해지",
    body: (
      <Items>
        <li>해지는 학원 화면 ‘운영팀에 요청하기’나 {COMPANY.email}로 요청해 주세요.</li>
        <li>해지하면 다음 청구일부터 청구하지 않아요. 이미 시작된 기간은 끝날 때까지 쓸 수 있어요.</li>
        <li>무료 체험 중에 해지하면 비용이 없어요.</li>
      </Items>
    ),
  },
  {
    title: "환불",
    body: (
      <Items>
        <li>청구일부터 7일 안에 해지를 요청하고, 그 기간에 학부모 안내를 한 건도 보내지 않았다면 그 달 이용료를 모두 돌려드려요.</li>
        <li>회사 잘못으로 서비스를 쓰지 못한 날이 있으면, 그 날수만큼 날짜로 나눠 돌려드리거나 다음 이용료에서 빼 드려요.</li>
        <li>그 밖에 이미 시작된 기간의 이용료는 돌려드리지 않아요.</li>
        <li>환불은 요청을 받은 날부터 영업일 7일 안에 입금하신 계좌로 보내 드려요.</li>
      </Items>
    ),
  },
];

export default function PricingPage() {
  return (
    <LegalDocument
      title="요금 안내"
      version={PRICING_VERSION}
      intro={
        <p>
          {COMPANY.serviceName}은 학원·강사가 내는 월 이용료로 운영돼요. 학부모는 아무것도 설치하거나 내지 않아요. 자세한 조건은{" "}
          <Link href="/terms" className="underline">
            이용약관
          </Link>
          을 따릅니다.
        </p>
      }
      sections={sections}
    />
  );
}
