import type { Metadata } from "next";
import { Items, LegalDocument, type LegalSection } from "@/components/marketing/LegalDocument";
import { COMPANY, TERMS_VERSION } from "@/lib/company";

export const metadata: Metadata = { title: "개인정보처리방침 - 에듀픽" };

const sections: LegalSection[] = [
  {
    title: "처리하는 개인정보와 목적",
    body: (
      <>
        <p>
          <b className="text-text-primary">① 강사·원장 회원 정보</b> — 회사가 직접 처리합니다.
        </p>
        <Items>
          <li>항목: 이름, 이메일, 휴대폰 번호, 비밀번호(복원할 수 없게 암호화), 학원 이름·주소·전화번호, 수강료 입금 계좌(은행, 계좌번호, 예금주)</li>
          <li>카카오로 가입하면 카카오 회원번호, 닉네임, 프로필 사진, 이메일(동의한 경우)</li>
          <li>목적: 회원 식별과 로그인, 비밀번호 재설정 인증, 서비스 제공, 문의 응대, 공지 전달</li>
        </Items>
        <p className="pt-2">
          <b className="text-text-primary">② 원생·학부모 정보</b> — 강사가 학원 운영을 위해 등록하며, 회사는 강사의 위탁을 받아 처리합니다.
        </p>
        <Items>
          <li>항목: 원생 이름, 학부모 이름, 학부모 휴대폰 번호, 반, 월 수강료, 수업 시작일, 메모, 청구·납부 내역, 학부모가 알린 입금자명, 출결 기록</li>
          <li>대기자: 아이 이름, 학부모 이름, 학부모 휴대폰 번호, 대기 중인 반, 메모, 빈자리 안내 응답. 학부모가 학원 링크로 직접 신청하면 아이 출생연도, 동의 시각, 카카오 회원번호(카카오로 확인한 경우, 중복 신청 확인용)도 받습니다.</li>
          <li>목적: 수강료 청구 안내, 납부 확인, 미납 안내, 공지 발송, 출결·결석 안내, 빈자리 안내와 등록</li>
        </Items>
        <p className="pt-2">
          <b className="text-text-primary">③ 자동으로 생기는 정보</b> — 접속 IP, 접속 시각, 오류 기록. 보안, 부정 이용 방지, 오류 해결에만 씁니다.
        </p>
      </>
    ),
  },
  {
    title: "보유 기간",
    body: (
      <>
        <p>개인정보는 목적을 이루면 바로 파기합니다. 다만 아래의 경우에는 정한 기간 동안 보관합니다.</p>
        <Items>
          <li>회원 정보: 탈퇴할 때까지. 탈퇴하면 바로 파기합니다.</li>
          <li>원생·학부모 정보: 강사가 지우거나 강사 회원이 탈퇴할 때까지.</li>
          <li>대기자 정보: 대기 중에는 강사가 지울 때까지. 등록되거나 대기를 그만두면 6개월 뒤 파기합니다.</li>
          <li>문자 발송 기록: 발송일부터 1년(분쟁 대응).</li>
          <li>비밀번호 재설정 인증 기록: 발급일부터 1년.</li>
          <li>법령이 보관 기간을 따로 정한 정보는 그 기간 동안 보관합니다.</li>
        </Items>
      </>
    ),
  },
  {
    title: "제3자 제공",
    body: <p>회사는 개인정보를 제3자에게 제공하지 않습니다. 법령에 근거가 있거나 수사기관이 법에 따라 요청하는 경우는 예외입니다.</p>,
  },
  {
    title: "처리 위탁",
    body: (
      <>
        <p>서비스 제공을 위해 아래 업체에 처리를 맡기고 있습니다.</p>
        <Items>
          <li>Railway Corp.: 서버와 데이터베이스 운영</li>
          <li>솔라피(Solapi): 문자·알림톡 발송(수신번호와 발송 내용)</li>
          <li>Functional Software, Inc.(Sentry): 오류 기록 수집. 개인정보는 보내지 않도록 설정합니다</li>
        </Items>
        <p>위탁 업체가 바뀌면 이 방침을 고쳐 알립니다.</p>
      </>
    ),
  },
  {
    title: "국외 이전",
    body: (
      <>
        <p>서버와 오류 기록 서비스가 해외에 있어 개인정보가 국외로 이전됩니다.</p>
        <Items>
          <li>Railway Corp.(미국 회사, 서버 위치 싱가포르): 1번의 모든 항목. 서비스 이용 중 네트워크로 이전되며, 보유 기간은 2번과 같습니다.</li>
          <li>Functional Software, Inc.(미국): 오류가 났을 때의 접속 경로와 오류 내용. Sentry 요금제의 보관 기간(최대 90일) 동안 보관합니다.</li>
        </Items>
        <p>국외 이전을 원하지 않으면 회원 탈퇴로 거부할 수 있습니다. 다만 이 경우 서비스를 이용할 수 없습니다.</p>
      </>
    ),
  },
  {
    title: "파기 방법",
    body: <p>전자 파일은 복구할 수 없는 방법으로 지우고, 종이 문서는 분쇄하거나 소각합니다.</p>,
  },
  {
    title: "정보주체의 권리",
    body: (
      <>
        <p>
          누구든지 자신의 개인정보를 열람, 정정, 삭제하거나 처리 정지를 요구할 수 있습니다. 강사 회원은 계정 화면에서 직접 고치거나 탈퇴할 수 있고, 아래 연락처로 요청할 수도 있습니다.
        </p>
        <p>
          학부모는 먼저 학원(강사)에 요청해 주세요. 학원에 연락이 닿지 않으면 회사에 요청할 수 있고, 회사는 학원에 알려 처리를 돕습니다.
        </p>
      </>
    ),
  },
  {
    title: "안전성 확보 조치",
    body: (
      <Items>
        <li>비밀번호는 복원할 수 없는 방식(scrypt)으로 암호화해 저장합니다.</li>
        <li>모든 통신은 암호화(HTTPS)합니다.</li>
        <li>학부모 결제 안내 링크는 추측할 수 없는 주소로 만들고, 학부모 연락처는 보여 주지 않습니다.</li>
        <li>강사는 자기 학원의 정보에만 접근할 수 있습니다.</li>
        <li>반복된 로그인 시도를 막고, 접근 기록을 남깁니다.</li>
      </Items>
    ),
  },
  {
    title: "쿠키 등 자동 수집 장치",
    body: <p>로그인 상태를 유지하기 위해 브라우저 저장소를 씁니다. 광고나 행태 분석을 위한 쿠키는 쓰지 않습니다.</p>,
  },
  {
    title: "개인정보 보호책임자",
    body: (
      <Items>
        <li>보호책임자: {COMPANY.privacyOfficer}</li>
        <li>연락처: {COMPANY.privacyOfficerContact}</li>
      </Items>
    ),
  },
  {
    title: "권익침해 구제 방법",
    body: (
      <>
        <p>개인정보 침해에 대한 상담이나 신고는 아래 기관에 할 수 있습니다.</p>
        <Items>
          <li>개인정보분쟁조정위원회: 1833-6972 (www.kopico.go.kr)</li>
          <li>개인정보침해신고센터: 118 (privacy.kisa.or.kr)</li>
          <li>대검찰청: 1301 (www.spo.go.kr)</li>
          <li>경찰청: 182 (ecrm.police.go.kr)</li>
        </Items>
      </>
    ),
  },
  {
    title: "방침의 변경",
    body: <p>이 방침을 바꾸면 시행 7일 전에 서비스 화면으로 알립니다. 중요한 내용이 바뀌면 30일 전에 알립니다.</p>,
  },
];

export default function PrivacyPage() {
  return (
    <LegalDocument
      title="개인정보처리방침"
      version={TERMS_VERSION}
      intro={
        <p>
          {COMPANY.name}(이하 ‘회사’)는 {COMPANY.serviceName} 서비스를 운영하며 「개인정보 보호법」에 따라 이용자의 개인정보를 보호합니다. 이 방침은 회사가 어떤 개인정보를 왜, 얼마나 처리하는지 알려 드립니다.
        </p>
      }
      sections={sections}
    />
  );
}
