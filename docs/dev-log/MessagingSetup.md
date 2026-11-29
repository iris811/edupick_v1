# 문자·알림톡 발송 설정 가이드

> 작성: 2026-11-28 · 관련 코드: `apps/api/src/messaging/`

기본값은 `MESSAGING_PROVIDER=mock`이다. 이 상태에서는 실제로 발송되지 않고, 발송 기록(`MessageLog`)과 화면 흐름만 동작한다.
실제 학부모에게 보내려면 아래 순서대로 설정한다.

## 1단계 — 문자(SMS/LMS)로 먼저 시작 (영업일 1~2일)

1. [솔라피](https://solapi.com) 가입 후 사업자 정보를 등록한다.
2. **발신번호를 등록한다.** 학원 대표번호나 본인 휴대폰을 쓰고, 통신서비스 이용증명원 같은 서류 인증이 필요하다.
3. 콘솔 > 개발/연동 > API Key를 발급받는다.
4. `apps/api/.env`에 다음 값을 넣는다:
   ```env
   MESSAGING_PROVIDER=solapi
   SOLAPI_API_KEY=...
   SOLAPI_API_SECRET=...
   SOLAPI_SENDER=021234567      # 등록된 발신번호
   WEB_BASE_URL=https://<배포된 웹 주소>
   ```
5. 본인 번호로 원생 1명을 등록하고 청구 안내를 보내서 수신되는지 확인한다.

> 요금 참고(솔라피 공시가 기준으로 직접 확인할 것): SMS는 건당 약 20원, LMS는 약 50원, 알림톡은 약 13원.
> 학부모 30명에게 월 납부 안내와 미납 다시 안내 1회를 보내면 문자 기준 월 3천 원 안팎이다.

## 2단계 — 카카오 알림톡으로 전환 (영업일 3~7일)

1. [카카오 비즈니스](https://business.kakao.com)에서 **카카오톡 채널**을 만들고 **비즈니스 인증**(사업자등록증)을 받는다.
2. 솔라피 콘솔 > 카카오 채널 연동에서 채널을 연결하고 `pfId`를 확인한다.
3. 솔라피 콘솔에서 **템플릿 10개**를 등록하고 검수를 요청한다. 본문·버튼·변수 예시는 **`AlimtalkTemplates.md`**에 정리해 두었다(원본은 `src/messaging/message-templates.ts`의 `ALIMTALK_TEMPLATES`). 글자 하나까지 그대로 쓴다.
   - 대상: 납부 안내, 납부 확인 요청, 학원 안내(공지), 수업 변경, 출결, 빈자리 안내, 등록 확정
   - 공지(NOTICE)는 내용 전체가 변수라 반려될 수 있다. 반려되면 템플릿 ID를 비워 둔다. 그러면 공지는 문자(LMS)로 나간다.
   - 버튼 도메인은 검수 시점의 실제 서비스 도메인이어야 하므로 **배포를 먼저 해야 한다.**
4. 승인되면 `.env`에 다음 값을 추가한다:
   ```env
   SOLAPI_PFID=...
   ALIMTALK_TEMPLATE_INVOICE=...
   ALIMTALK_TEMPLATE_REMINDER=...
   ALIMTALK_TEMPLATE_NOTICE=...    # 반려되면 비워 둠
   ALIMTALK_TEMPLATE_CLASS_CANCEL=...
   ALIMTALK_TEMPLATE_CLASS_VENUE=...
   ALIMTALK_TEMPLATE_CLASS_TIME=...
   ALIMTALK_TEMPLATE_ABSENCE=...
   ALIMTALK_TEMPLATE_SEAT_OFFER=...
   ALIMTALK_TEMPLATE_SEAT_OFFER_TURN=...
   ALIMTALK_TEMPLATE_ENROLL_CONFIRM=...
   ```
5. 알림톡 발송에 실패하면(학부모가 카카오톡 미사용 등) 솔라피가 같은 내용을 문자로 대체 발송한다.

## 확인이 필요한 부분

- 솔라피 API 요청과 응답 형식(`send-many/detail`, HMAC 인증 헤더)은 공식 문서 기준으로 구현했고, mock fetch 단위 테스트(`apps/api/test/messaging.spec.ts`)로만 검증했다. **실제 API 키로 1건을 보내 보는 확인이 아직 남아 있다.**
- 결제 안내 링크는 `payToken`(추측 불가능한 24자)만 알면 열린다. 학원 계좌와 원생 이름 외의 개인정보(학부모 연락처 등)는 노출하지 않는다.
