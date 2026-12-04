# 개발 인수인계 메모

> 마지막 갱신: 2026-12-03 · 다음에 개발을 다시 시작할 때 이 문서부터 읽는다. 날짜별 기록은 같은 폴더의 `YYYY-MM-DD.md`, 기록 규칙은 `README.md`.

## 1. 지금 어디까지 왔나

- **방향**: 강사 혼자서도 쓰는 ‘공지 + 수납 + 알림톡’ 도구로 범위를 좁혔다. 결정 배경은 `docs/DecisionLog.md` 9장에 있다.
- **완료**: 원생 명단, 월 수납(계좌이체), 공지 발송, 학부모 결제 안내 페이지, 발송 추상화(mock/솔라피)를 만들었다. Railway 운영 배포까지 마쳤다.
- **발송**: 아직 테스트 모드(`MESSAGING_PROVIDER=mock`)라 실제 문자는 나가지 않는다.
- **운영 배포 상태(2026-12-03)**: 운영 서버는 `cd260cc`(요금제·차량 카톡·지도)까지 배포됐다. 11-30 미배포분(운영자 2단계 인증·요청 메일·학원 시작 마법사)도 함께 나갔고, 마이그레이션 `20261130150000_admin_otp`, `20261201090000_onboarding`, `20261203090000_plans_shuttle_kakao`가 적용됐다. 운영자 2단계 인증은 `ADMIN_2FA` 변수대로(데모 단계는 꺼 둠).
- **PC 추가 청구 표·출결·공지 배치(2026-12-04)**: 여러 건 입금 확인은 `useBulkPaid`·`BulkPaidList`(`InvoiceTable.tsx`)로 모아 월 수강료·추가 청구가 함께 쓴다. `ExtraCharges`의 목록 `ChargesTable`과 항목 상세 `InvoiceTable`은 `useIsDesktop()`일 때만. 출결·공지는 CSS(`lg:grid`)로만 두 칸(출결 목록은 `xl`에서 두 줄). E2E `desktop.spec.ts` 네 번째 테스트.
- **PC 엑셀 붙여넣기 표(2026-12-04, 2026-12-04 운영 배포 `e0dcc82`)**: 규칙 `lib/roster-import.ts`(`parseImport`·`validateImport`·`toStudentInput`, 휴대폰은 서버 `normalizePhone`과 같은 정규식, 중복은 이름+휴대폰·퇴원 제외로 서버와 같게), 화면 `components/teacher/PasteGrid.tsx`. `Sheet`에 `wide`(lg에서 max-w-5xl). 등록은 기존 `POST …/students/bulk`(`create.mutateAsync`), 응답 `failed[].row`(보낸 순서 1부터)로 실패 줄만 표에 남긴다. E2E `desktop.spec.ts` 세 번째 테스트. PC 4단계 끝.
- **PC 수납 표(2026-12-04, 2026-12-04 운영 배포 `e0dcc82`)**: `components/teacher/InvoiceTable.tsx`(`bulkTargets`: 입금 확인=입금 알림+보내지 못한 것 아닌 미납, 납부 안내=안 보냄, 다시 안내=납부일 지난 미납). 수납 화면 월 수강료에서 `useIsDesktop()`일 때만. 여러 건 입금 확인은 `PATCH /studio/invoices/:id {status: PAID}`를 5건씩, 되돌리기는 원래 상태로 PATCH. 안내는 기존 확인 시트(`pending.kind send/remind`)를 그대로. 추가 청구(`ExtraCharges`)는 아직 카드 목록. E2E `desktop.spec.ts` 두 번째 테스트.
- **PC 원생 표(2026-12-04, 2026-12-04 운영 배포 `e0dcc82`)**: `components/teacher/RosterTable.tsx`(정렬 `sortStudents`, 고르기·한꺼번에 바꾸기 줄), 원생 화면에서 `useIsDesktop()`(`lib/use-media-query.ts`, 1024px)일 때만 표를 그린다 — CSS로 숨겨 두 벌 그리면 숨은 쪽이 테스트·화면 읽기에 잡혀서. 한꺼번에 바꾸기는 새 API 없이 `PATCH /studio/students/:id`를 5명씩 부른다(실패한 이름은 안내). E2E `desktop.spec.ts`에 정렬·한꺼번에 휴원·줄 누르기.
- **PC 화면 틀(2026-12-03 밤, 2026-12-04 운영 배포 `e0dcc82`)**: `(teacher)/layout.tsx`에 `studio-shell` 클래스와 `lg:pl-60 lg:max-w-5xl`. `TeacherNav`가 lg 미만은 `TabBar`, lg 이상은 왼쪽 메뉴(`TeacherSidebar`, 강사에게 숨길 경로는 `MANAGER_ONLY`). `StickyActionBar`·`Toast`는 `[.studio-shell_&]:lg:` 변형으로 PC 위치를 바꾼다(학부모 화면은 영향 없음). E2E `desktop.spec.ts`(1440px). 다음 순서: 원생 표 → 수납 표 → 붙여넣기 미리보기 표.
- **학부모 페이지·납입증명서·엑셀(2026-12-03 밤, 2026-12-04 운영 배포 `e0dcc82`)**: `FamilyService`(`studio/family.service.ts`, 규칙 `family-rules.ts`, 테스트 `test/family-rules.spec.ts`·E2E `family.spec.ts`). 학부모 페이지 `/p/[familyToken]`(`RosterStudent.familyToken`, 마이그레이션 `20261204090000_family_link`) — 같은 학원·같은 학부모 번호(숫자만 비교)의 형제를 함께, 공개 API `GET /public/family/:token`, 결제 안내 응답에 `familyPath`. 납입증명서 `/certificate`(공개 `GET /public/family/:token/certificate?studentId&year`, 강사 `GET /studio/academies/:id/students/:sid/certificate`): 그 해(한국 시간) 입금 확인한 **월 수강료만**(`chargeKey=TUITION`) 입금한 달별로, 주민번호·주소는 빈칸. 엑셀 `GET /studio/academies/:id/export/students`·`export/invoices?from&to`(exceljs, 학원 관리자·관리자, 파일 이름은 `filename*`, CORS `exposedHeaders: Content-Disposition`). 웹 `api.download`.
- **가입 퍼널(2026-12-03 밤 운영 배포, `931fe9c`)**: `GET /admin/funnel?days=`(`admin/funnel.ts`의 `buildFunnel`, 테스트 `test/funnel.spec.ts`). 이벤트를 따로 쌓지 않고 가입·학원·원생·청구서·이용료 기록에서 다시 만든다. 대상은 자기 학원을 만든 사람 + 학원 없는 강사 가입자(다른 학원에 선생님으로만 들어간 사람·예전 학부모 앱 사용자 제외), 체험 학원 제외. 앞 단계를 건너뛰면 거기서 멈춘 것으로 본다. ‘시작 설정 끝’은 끝낸 때가 남지 않는다(`onboardingStep`이 비면 끝). 같이 고침: 테스트 학원 판단(`isTestAcademy`)이 이메일 없는 원장(카카오 가입)을 테스트로 빼던 것을 `.local`·`.test` 이메일만 빼도록(`isTestEmail`).
- **에듀픽 이용료(2026-12-03 밤 운영 배포, `6a02a50`)**: 마이그레이션 `20261203120000_platform_billing`·`20261203150000_platform_billing_notices` 적용. 배포한 날부터 기존 학원도 30일 체험 → 첫 청구는 2027-01-02 무렵. 그 전에 ‘서비스 시작 전 마지막 점검’(입금 계좌 등)을 끝낸다.
- **요금제·차량 카톡 전환(2026-12-03)**: BASIC/PLUS 요금제, 차량 알림 웹 푸시 → 알림톡, 정류장 지도. **2026-12-03 운영 배포 완료**(11-30 미배포분 포함). 마이그레이션 `20261203090000_plans_shuttle_kakao` 적용됨(체험 학원·차량을 만든 학원은 PLUS로, 웹 푸시 구독 테이블 삭제).
- **전체 화면·기능 목록**: `2026-11-30_화면과기능정리.md`(Word판 `.docx`, 캡처 포함).
- **진행 보고서**: `docs/dev-log/2026-11-28_진행보고.docx`

| 화면 | 주소 |
|---|---|
| 원생 명단 | `/studio/roster` |
| 월 수납 (납부 안내·입금확인·미납 다시 안내·납부일·계좌) | `/studio/billing` |
| 공지 보내기 | `/studio/notice` |
| 선생님 초대·담당 반 | `/studio/team` |
| 선생님 초대 링크(로그인 뒤 들어가기) | `/team/[code]` |
| 학부모 결제 안내 (로그인 없음) | `/pay/[token]` |
| 학원 시작 마법사(학원이 없을 때, 체험 학원 만들기) | `/studio/start` |
| 운영팀에 요청하기 | `/studio/support` |
| 운영자 화면(현황·학원·요청·오류·작업 기록·지표) | `/admin` |

## 2. 계정과 접근

| 대상 | 쓰는 계정 | 메모 |
|---|---|---|
| GitHub 저장소 `iris811/edupick_v1` | **iris811** | airan-maker 계정은 push 권한이 없다(403). `gh auth switch`로 바꾸고, git이 gh 계정을 쓰도록 `gh auth setup-git`을 실행해 둔 상태 |
| Railway | **iris 개인 Gmail 계정** | 예전 airan-maker 계정은 사용 한도 초과로 새 프로젝트를 만들 수 없다. 이 계정은 Workspace 사용 한도가 걸려 있지 않다 |
| Railway MCP (Claude Code) | 아직 airan-maker일 수 있음 | CLI와 따로 로그인된다. 쓰려면 `/mcp`에서 다시 인증해야 하고, 그 전까지는 CLI로 작업한다 |

계정 확인 명령:
```bash
gh auth status      # Active account가 iris811인지 확인
railway whoami      # Railway 로그인 계정 확인
```

## 3. 운영 환경 (Railway)

- 프로젝트 이름은 `edupick`, 환경은 `production`, 지역은 **싱가포르**(`asia-southeast1`)다. 2026-11-28에 미국 동부(iad)에서 옮겼다. 지역은 `railway scale --service <이름> southeast-asia=1 iad=0`으로 바꾼다.

| 서비스 | 주소 | 비고 |
|---|---|---|
| web | https://web-production-3d882be1.up.railway.app | `apps/web/Dockerfile` |
| api | https://api-production-2db62fae.up.railway.app | `apps/api/Dockerfile`, API 경로는 `/v1` |
| Postgres | 내부 전용 | 외부 접속(TCP 프록시) 없음 |

### 배포 방법
GitHub과 연결하지 않고, 저장소 루트에서 바로 올린다.
```bash
railway up --service api --detach
railway up --service web --detach
railway service list          # 상태 확인 (BUILDING → SUCCESS)
railway logs --service api    # 런타임 로그
railway logs --build --service web <deploymentId>   # 빌드 로그
```

### 서비스 변수
| 서비스 | 변수 | 값 / 설명 |
|---|---|---|
| api | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` 참조 |
| api | `JWT_SECRET`, `JWT_REFRESH_SECRET` | 무작위로 만들어 Railway에만 저장. 바꾸면 기존 로그인이 모두 풀린다 |
| api | `MESSAGING_PROVIDER` | `mock`. 솔라피 키를 받으면 `solapi`로 바꾼다 |
| api | `WEB_BASE_URL` | 웹 주소. 결제 안내 링크에 쓰인다 |
| api | `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | 오류 모니터링. 비우면 로그에만 남는다 |
| api | `ADMIN_EMAILS` | 운영자 화면(`/admin`)을 볼 수 있는 이메일, 쉼표로 구분. 운영은 `iris0404@gmail.com` |
| api | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | 운영자 메일(요청 알림, 새 학원·계좌 변경 알림, 시험 발송 모드의 운영자 인증번호). **아직 없음**. 없으면 api 로그에만 남는다 |
| api | `ADMIN_NOTIFY_EMAILS` | 운영자 알림 메일 받는 주소(없으면 `ADMIN_EMAILS`) |
| api | `NTS_API_KEY` | (선택) 공공데이터포털 국세청 사업자 상태 조회. 없으면 번호 형식만 확인 |
| api | `NEW_ACADEMY_DAILY_LIMIT` | (선택) 확인 전 새 학원의 하루 발송 상한. 기본 50 |
| api | `ADMIN_2FA` | **운영에 지금 `off`**(2026-11-30, 데모 단계라 대표님 결정). ⚠️ **실제 학원이 처음 가입하기 전에 이 변수를 지워 2단계 인증을 켠다**(SMTP 또는 솔라피 먼저) |
| api | `AUTH_RATE_LIMIT` | **e2e 전용**(`1000`). 운영에는 넣지 않는다 |
| api | `SOLAPI_*`, `ALIMTALK_TEMPLATE_*` | 실제 발송. 넣는 순서는 `PilotPrepGuide.md`에 있다 |
| api, web | `RAILWAY_DOCKERFILE_PATH` | 각 서비스의 Dockerfile 경로 |
| web | `NEXT_PUBLIC_API_URL` | `https://api-production-2db62fae.up.railway.app/v1` |

## 4. 알아 둘 함정

### 배포
- **`railway up`은 `.gitignore`를 따른다.** 예전에는 `images/` 규칙이 `apps/web/images`까지 막아서 웹 빌드가 실패했다. 지금은 `/images/`(루트 폴더만)로 고쳐 두었다. 새 ignore 규칙을 넣을 때는 앞에 `/`를 붙일지 따져 볼 것.
- **`NEXT_PUBLIC_*` 값은 빌드할 때 번들에 들어간다.** API 주소를 바꾸면 변수만 바꿔서는 안 되고 웹을 다시 빌드·배포해야 한다.
- **`.dockerignore`는 `**/node_modules` 형태로 써야 한다.** `node_modules`만 쓰면 루트 폴더에만 적용된다. 그러면 Windows에서 pnpm 링크 파일 때문에 빌드 컨텍스트 전송이 실패한다.
- **웹 `standalone` 출력은 Docker 빌드에서만 켠다**(`NEXT_OUTPUT_STANDALONE=1`). Windows에서 켜면 심볼릭 링크 권한 오류(EPERM)로 로컬 빌드가 실패한다.
- **API 이미지는 Debian(bookworm-slim) 기반이다.** Prisma `binaryTargets`가 `debian-openssl-3.0.x`라서 alpine으로 바꾸면 실행 중에 깨진다.
- **API는 시작할 때 `prisma migrate deploy`를 실행한다.** 마이그레이션은 반드시 `prisma migrate dev`로 만들어 커밋한 뒤 배포한다.

### 운영 DB
- **백업:** 크론 서비스 `db-backup`이 매일 03:30에 버킷 `edupick-db-backups`로 백업하고 30일 보관한다. 복구 방법은 `DbBackup.md`에 있다. 마이그레이션 배포 직전에는 `railway cron run --service db-backup --yes`로 한 번 받아 둔다.
- 외부에서 접속할 수 없다. SQL을 실행할 때는 Railway 대시보드의 **Postgres → Data 탭**에서 하는 것이 가장 간단하다.
- `railway ssh`를 쓰려면 SSH 키를 Railway에 등록해야 한다. Claude Code에서는 이 작업이 권한 확인에 막혔다.
- **사용자를 지우면 연결된 데이터가 모두 지워진다.** 학원, 원생, 청구서, 발송 기록이 함께 삭제된다(외래키 CASCADE). 예를 들면:
  ```sql
  DELETE FROM "User" WHERE email = '<테스트 계정 이메일>';
  ```
- 2026-11-28 운영 점검에 쓴 테스트 계정(`smoke-…@edupick.local`)은 대시보드에서 삭제했다.

### 로컬 개발
- **로컬 Docker Postgres는 5434 포트다.** 이 컴퓨터에 Windows용 PostgreSQL 18이 5433 포트로 따로 깔려 있다. 그래서 5433을 쓰면 빈 DB에 붙는다.
- 로컬 DB에는 수집한 학원 데이터 6,979건이 있다. 운영 DB는 비어 있다.
- 실행 방법은 `docs/LocalhostRunGuide.md`에 있다.
- **Windows에서 curl로 한글을 보내면 깨진다.** Git Bash 인코딩 문제이고 앱 문제는 아니다. 브라우저는 UTF-8로 보내므로 정상이다. 한글이 들어간 API 테스트는 UTF-8 파일에 담아 `--data-binary @file`로 보낸다.
- 이 컴퓨터에는 pandoc, LibreOffice, pdftoppm이 없다. Word 문서는 Word 자체(COM)로 PDF 변환까지만 확인할 수 있다.
- Chrome 확장(Claude in Chrome)이 연결되지 않으면 Edge headless로 화면을 찍는다. 다만 Edge headless는 창 폭이 약 500px 아래로 줄지 않는다. 휴대폰 폭은 390px `iframe`을 담은 HTML을 찍어서 확인한다. 로그인 전 화면만 확인할 수 있다.

### 웹 구조 (세 영역)
URL은 그대로이고, 폴더만 route group으로 나눴다.

| 영역 | 폴더 | 주소 | 상태 |
|---|---|---|---|
| 소개 | `app/(marketing)/` | `/` (강사 중심), `/parents` (학부모 안내) | 공개 |
| 강사용 | `app/(teacher)/studio/` | `/studio`, `/studio/{attendance,billing,roster,notice,waitlist,account,academies,classes}` | 공개(로그인 필요). 하단 탭: 홈·출결·수납·원생·공지, 계정은 홈 오른쪽 위 |
| 학부모 링크 | `app/(parent)/(link)/` | `/pay/[token]` | 항상 공개, 로그인 없음 |
| 학부모 앱 | `app/(parent)/(app)/` | `/home`, `/discover`, `/calendar`, `/mypage` | **닫힘** → `/parents`로 이동 |
| 로그인·가입 | `app/(auth)/` | `/login`, `/signup`, `/forgot-password`, `/kakao/callback`, `/onboarding` | 가입 기본 역할은 강사. 약관 동의·휴대폰 필수 |
| 운영자 | `app/(admin)/` | `/admin`(현황), `/admin/academies`(찾기·상세·수정), `/admin/requests`, `/admin/errors`, `/admin/audit`, `/admin/pilot` | `ADMIN_EMAILS` 계정만. 공통 틀 `components/admin/AdminShell.tsx` |
| 약관 | `app/(marketing)/` | `/terms`, `/privacy` | 사업자 정보는 `lib/company.ts` |

- 컴포넌트도 영역별로 둔다: `components/teacher/`(StudioPageShell, TeacherNav, SwitchToTeacherCard), `components/parent/`(ParentNav), `components/marketing/`(CtaLink, CharacterSprite). 하단 탭은 공통 `components/ui/TabBar.tsx`를 쓴다.
- 학부모 앱을 다시 열려면 web 서비스 변수에 `NEXT_PUBLIC_PARENT_APP=on`을 넣고 다시 빌드한다. `next.config.ts`의 redirects와 `lib/role-ui.ts`의 `getRoleHomePath`가 이 값을 본다.
- 학부모 계정이 강사 화면에 들어오면 ‘강사 계정으로 바꾸기’ 카드가 뜬다(`PATCH /users/me/role`).
- 예전 `/instructor`는 `/`로 이동한다. 예전 강사 화면(`/studio/students`, `payments`, `announcements`, `statistics`)은 삭제했다.

### 디자인
- 원칙, 토큰, 컴포넌트, 체크리스트는 `docs/design/DesignPrinciples.md`에 있다.
  - 임의 색·그림자·모서리(`#xxxxxx`, `shadow-[...]`, `rounded-[..px]`)는 쓰지 않는다.
  - 12px보다 작은 글자를 쓰지 않는다. 입력칸 글자는 16px다.
  - 누르는 곳은 44px 이상이다.
- 공통 컴포넌트는 `components/ui/`에 있다(Button, Field, Feedback(Sheet·ConfirmSheet·Notice·Toast·SegmentedTabs), Layout(PageHeader·StickyActionBar·EmptyState), Badge, TabBar).
- 로그인한 화면을 확인할 때는 Edge를 DevTools 프로토콜로 띄워 localStorage에 토큰을 넣고 390px로 캡처한다. 방법은 `docs/dev-log/2026-11-28.md`에 있다. Edge를 `--remote-debugging-port`로 띄우고 `Emulation.setDeviceMetricsOverride`로 화면 크기를 정한다.

### 메시지(카카오톡 기본)와 제품 규칙
- 학부모에게 가는 메시지는 `ALIMTALK_TEMPLATES`(message-templates.ts)의 빌더로 만들고, `messaging.compose()`로 보낸다. 새 종류를 만들 때는 `docs/design/ProductRules.md` R3 순서를 따른다.
- 실패 화면은 `FailedSendSheet`·`FixPhoneField`를 쓰고, 반 고르기는 `ClassFilter`를 쓴다(R6~R9).

### 체험(데모) 계정
- 학원 종류별 체험 계정 5개(`demo-<종류>@edupick.local`)는 `src/scripts/demo-seed.ts`로 만든다. 비밀번호와 실행 명령은 `docs/dev-log/test-accounts.local.md`(git 제외)에 있다.
- 운영에서 실행하는 명령: `railway ssh --service api -- 'DEMO_SEED_PASSWORDS="…" node dist/scripts/demo-seed.js'`. 날짜는 실행한 날 기준이라, 영업 설명 전날 다시 돌리면 데이터가 새로워진다.
- `Academy.isDemo = true`인 학원은 `MessagingService.dispatch`가 항상 테스트 발송기로 보낸다. **발송 경로를 새로 만들 때도 `dispatch`를 거쳐야** 이 안전장치가 걸린다.

### 수업 변경(휴강·장소·시간)
- `ClassChange`는 (반, 날짜)마다 하나다. 문구는 `src/studio/class-change.ts`의 `classChangeNotice`가 만들고, 발송은 `StudioService.sendBroadcast`로 한다.
- 출결 쪽 처리는 모두 CANCEL(휴강)만 본다. 장소·시간 변경은 출결에 영향이 없다. 해당하는 곳:
  - `getDay`의 `rows[].cancelled`와 `summary.cancelled`
  - 결석 알림 대상에서 빼기
  - 원생 월 요약의 `cancelledDates`

### 추가 청구(대회비 등)
- 청구서는 (원생, 월, `chargeKey`)마다 하나다. 월 수강료는 `chargeKey = 'TUITION'`(상수 `TUITION`)이고, 추가 청구는 `Charge.id`다. **월 수강료를 다루는 쿼리에는 반드시 `chargeKey: TUITION`을 넣는다.** 넣지 않으면 추가 청구가 섞인다.
- 추가 청구 문자는 `title`이 있는 청구서에서 `extraChargeMessage`로 만든다. 알림톡은 쓰지 않는다(항목형 템플릿 승인 전).

### 차량(PLUS 요금제, 2026-12-03 카톡 전환)
- **요금제**: `Academy.plan`(BASIC·PLUS). 서버 판단은 `src/studio/plan.ts`(`assertPlan` → 403 `code: PLAN_REQUIRED`), 웹은 `lib/plans.ts`(요금제 이름은 여기 `label`만). 차량 API(강사·인솔·학부모 링크)와 결제 안내의 차량 링크가 모두 PLUS를 본다. 요금제는 운영자 화면 학원 고치기에서 바꾼다. 강사 ‘신청하기’는 `SupportRequest`(category `PLAN`).
- **학부모 알림은 알림톡만**: `BusService.notifyParents` → `shuttleMessage`(탑승·하차·미탑승·곧 도착 4개 템플릿) → `composeAlimtalkOnly`(문자 대체 없음, 승인 템플릿 없으면 안 보냄). 같은 운행의 같은 알림은 `BusRun.notifiedKeys`로 한 번만(되돌렸다 다시 눌러도). 곧 도착은 그날 휴강·휴원 원생 제외. `BusEvent.notified`는 보낸 카톡 수.
- **웹 푸시는 없앴다**: `PushService`·`web-push`·`PushSubscription`·`/public/ride/*/subscribe` 삭제. `public/sw.js`는 예전 등록을 스스로 지우는 용도로만 남겼다. 운영 api의 `VAPID_*` 변수는 2026-12-03에 지웠다.
- **지도**: `components/map/KakaoMap.tsx`(카카오맵 JS SDK, 키는 `NEXT_PUBLIC_KAKAO_JS_KEY`). 정류장 `BusStop.lat/lng/address`(선택). 노선 만들기에서 장소·주소 검색이나 지도를 눌러 고르고, 인솔 운행 화면 아래에 노선 지도(다음 정류장·끝난 정류장·내 위치)를 보여 준다. **2026-12-03 로컬 확인 때 카카오가 `SuspendedAppException`을 돌려줘 지도가 안 떴다** → 카카오 개발자 콘솔에서 이 앱의 ‘카카오맵’ 사용 설정을 켜고, 플랫폼 Web에 운영 도메인·`http://localhost:3000`을 등록해야 한다. 지도가 안 떠도 다른 기능은 그대로 된다.

#### (이전) 차량 알림 1단계 메모 — 웹 푸시 관련 줄은 2026-12-03부터 해당 없음
- **운영 웹 푸시 키**: 2026-11-29 적용 완료(키 짝 확인, 학부모 링크 API가 공개 키를 줌). `VAPID_SUBJECT`는 아직 없어 기본값(`https://edupick.app`)을 쓴다. 키는 바꾸지 않는다(바꾸면 구독이 모두 끊김).
- **체험 학원 운행 화면 PIN은 `2580`**(`DEMO_SHUTTLE_PIN`). 링크는 데모를 다시 만들면 바뀐다(`test-accounts.local.md`).
- 모델은 `Vehicle`·`Bus*`(`BusRoute`·`BusStop`·`BusRider`·`BusRun`·`BusEvent`)와 `PushSubscription`이다. **예전 `ShuttleRoute`·`ShuttleStop`(초기 기획)은 쓰지 않는다. 새 코드에서도 쓰지 않는다.**
- 인솔 교사 공개 API는 `/public/shuttle/:guideToken/*`이다. PIN으로 받은 세션을 `x-shuttle-session` 헤더에 담는다(HMAC, 16시간). 학부모 API는 `/public/ride/:token/*`이다.
- 웹 푸시는 `PushService`가 보낸다. `VAPID_*` 키가 없으면 보내지 않는다(`WebPushSetup.md`). 서비스 워커는 `apps/web/public/sw.js`다.
- **학원 시작·새 학원 상한**(2026-11-30): 학원이 없으면 `/studio/start` 마법사. 새 학원(`verifiedAt` 없음, 체험 제외)은 `dispatch`에서 하루 50건(`NEW_ACADEMY_DAILY_LIMIT`), 넘친 것은 ‘실패(한도)’로 남는다. 운영자가 학원 상세에서 ‘확인하기’로 푼다. OWNER는 화면에서 ‘학원 관리자’, 직함은 `Academy.ownerTitle`·`AcademyMember.title`. 체험 학원은 `seedAcademy`(demo-seed.ts)로 만든다.
- **운영자 2단계 인증·메일**(2026-11-30): `/admin`은 ADMIN_EMAILS + 휴대폰 인증번호(12시간 토큰, `x-admin-2fa`). 인증번호 길은 `pickOtpChannel`: 실제 발송(솔라피)이면 휴대폰 문자(번호 필수), 시험 발송 모드면 **운영자 메일만**(SMTP 필요, 휴대폰 번호 없어도 됨, 메일 실패 시 오류로 알림), SMTP도 없으면 api 로그에만. `ADMIN_2FA=off`는 원래 e2e용인데, **데모 단계 동안 운영에도 넣어 두었다(2026-11-30)**. 실제 학원 가입 전에 지운다. 요청 알림 메일은 `SMTP_*`·`ADMIN_NOTIFY_EMAILS`.
- **운영자 화면**(2026-11-30): 모든 수정은 이유가 필수이고 `AdminAuditLog`에 바뀐 값 전·후가 남는다(지우는 API 없음). 학원 상세를 연 것도 `academy.view`로 남는다. 학원으로 로그인해 대신 쓰는 기능(impersonation)은 일부러 두지 않았다. 청구서는 학원이 직접 고칠 수 있어 운영자 화면에서는 보기만 한다. 서버 5xx와 화면 오류는 `ErrorStoreService`가 `ErrorEvent`에 종류별로 묶어 센다(경로의 ID·링크 토큰은 지워서 저장). ‘해결’로 표시한 오류가 다시 나면 자동으로 다시 열린다. 학원 요청은 `SupportRequest`(강사 `/studio/support`, 운영자 `/admin/requests`), 답변은 강사 화면에만 보이고 알림은 가지 않는다.
- **차량 카톡 보완**(2026-11-30): 웹 푸시가 기본이다. 학원이 `shuttleKakaoFallback`을 켜면 웹 푸시가 0건 간 원생에게만 ‘곧 도착’ 알림톡(`SHUTTLE_ARRIVING`, 문자 대체 없음, 승인 템플릿 없으면 안 나감). 알림 켜기 안내는 `SHUTTLE_SETUP`(강사가 눌러서). 카톡 안 브라우저에서는 웹 푸시를 못 켜서 학부모 화면이 ‘크롬·사파리로 열기’를 보여 준다.
- **웹 푸시 구독 DTO**: `PushSubscription.toJSON()`에는 `expirationTime`이 들어 있다. API는 `forbidNonWhitelisted`라 DTO에 없는 값이 있으면 400을 낸다(2026-11-30 고침). Nest 검증 오류의 `message`는 배열이다.
- 문구·시각·안 내린 아이 판정은 `src/studio/bus.ts`(단위 테스트 있음)에 있다.
- **알림 기준은 인솔 선생님이 누르는 버튼이다(GPS 없음).** 탔어요·안 탔어요·내렸어요는 그 원생 학부모에게, 곧 도착은 그 정류장 원생 학부모 모두에게 간다. 강사 차량 화면 ‘이렇게 작동해요’와 노선별 ‘알림 켠 학부모 n/m명’(`subscribedCount`)이 이를 보여 준다.

### 여러 선생님(팀)
- 역할은 `AcademyRole`: **OWNER**(학원을 만든 사람, `Academy.ownerId` — 행이 없어도 OWNER. 화면 이름은 **‘학원 관리자’**(2026-11-30), 원장·실장 같은 직함은 `ownerTitle`·`AcademyMember.title`로 따로), **MANAGER**(관리자: 학원 관리자와 같은 화면, 강사만 관리), **TEACHER**(강사: 담당 반만).
- 강사의 담당 반은 `Class.instructorId`다(반마다 한 명). 배정은 `/studio/team`에서 한다.
- **권한 판단은 `AcademyAccessService` 한 곳에서 한다.** 새 API를 만들 때 `ownerId !== userId`로 비교하지 말고 `access.assert(userId, academyId, 'MANAGER' | 'TEACHER')`를 쓴다. 강사가 쓰는 API는 `classFilter`·`assertClass`로 담당 반만 보이게 한다.
- 강사가 쓰는 것: 출결, 원생 보기(읽기만), 공지(담당 반만), 휴강·수업 변경(담당 반만), 발송 실패 번호 고치기. 수납·차량·대기·설정은 원장·관리자(`StudioPageShell managerOnly`).
- **학원 관리자 넘기기**(예전 ‘원장 넘기기’): 학원 관리자만, 이미 들어온 선생님에게(`POST /studio/academies/:id/transfer-owner`). `Academy.ownerId`가 바뀌고, 넘긴 사람은 관리자(MANAGER) 행으로 남는다. 쓰지 않은 관리자 초대 링크는 지운다.
- **초대 링크 주의**: 학원 관리자가 자기 휴대폰(로그인된 브라우저)에서 링크를 누르면 ‘이미 학원 관리자’라 아무도 추가되지 않는다. 초대 화면은 지금 로그인한 계정과 ‘이미 이 학원의 원장이에요’를 보여 주고 ‘로그아웃하고 다른 계정으로’ 버튼을 둔다. 선생님은 본인 휴대폰에서 링크를 열고 로그인·가입한 뒤 ‘들어가기’를 눌러야 `AcademyMember`가 생긴다.
- 초대 링크는 `AcademyInvite`(7일, 한 번). 로그인 전이면 `/login?next=/team/…`로 갔다가 돌아온다(`lib/next-path.ts`, 카카오 로그인도 sessionStorage로 이어 감). 학부모 계정이 들어오면 선생님 계정으로 바뀐다.

### 납부일
- 학원 설정 `payDayMode`: **FIXED**(모두 `payDay`일, 첫 달 일할 계산) / **START_DAY**(원생마다 수업 시작일의 날짜, 첫 달도 정가). 원생별 `RosterStudent.payDay`가 있으면 그것을 쓴다. 계산은 `billing-calc.ts`의 `payDayOf`·`dueDateOf`(단위 테스트 있음).
- 청구서 납부기한은 원생마다 그 달 납부일이다. **이미 지난 날이면 보내는 날(오늘)로 한다**(늦게 보낸 청구가 바로 ‘미납’이 되지 않게). 미리보기도 같은 규칙.
- 예전에 시작일 없이 등록한 원생은 원생 화면 위에 ‘수업 시작일이 없는 원생 n명’ 안내와 ‘만 보기’ 버튼이 뜬다(납부일은 학원 기본값으로 계산).
- **수업 시작일은 필수**다(한 명씩·엑셀 붙여넣기·대기자 등록 API 모두). 붙여넣기 열은 이름·학부모 휴대폰·수업 시작일·월 수강료. 학부모 이름은 받지 않는다(예전 데이터는 그대로 보임).
- 납부일 자동 안내(`autoInvoiceEnabled`, 당일·1일 전·3일 전): 매일 10시 `runAutoInvoices`가 ‘알릴 날 ≤ 오늘 ≤ 납부일’인 원생의 청구서를 만들어 보낸다. 납부일이 지난 원생은 자동으로 보내지 않는다. 관리자 화면 대신 `POST /admin/auto-invoice/run`으로 바로 돌릴 수 있다.
- 화면 상태: **납부 전**(보냈고 납부일 전·당일) / **미납**(납부일 지남, 실패·안 보냄 포함) — `InvoiceRow.dueState`. ‘다시 안내’(예전 ‘독촉’)는 납부일이 지난 미납에만 버튼이 있다. 납부 전에 다시 보내려면 ‘더보기 → 납부 안내 다시 보내기’.

### 학부모 메시지 문구
- 모든 알림톡은 ‘안녕하세요, 학부모님.’으로 시작하는 합니다체다(규칙 `docs/design/ProductRules.md` R15). 납부 안내에는 ‘입금자명: 학생 이름’ 줄이 있고, 결제 안내 화면도 입금자명에 학생 이름을 미리 넣는다.
- 수업 변경은 템플릿 3개(`CLASS_CANCEL`·`CLASS_VENUE`·`CLASS_TIME`). 이유 목록과 안내문 앞말(‘부득이한 강사 개인 사정으로 인해’)은 `class-change.ts`의 `CLASS_CHANGE_REASONS`가 원본이고, 웹 미리보기는 `/studio/messaging/templates`의 `classChange`로 받는다.
- 템플릿을 고치면 `AlimtalkTemplates.md`의 본문 부분을 코드에서 다시 만든다(빌드한 `dist/messaging/message-templates.js`의 `ALIMTALK_TEMPLATES`를 읽어 표·본문·환경 변수 목록을 쓴다).

### 대기자 C단계(공개 대기 신청)
- 공개 API는 `src/studio/public-join.controller.ts`/`public-join.service.ts`(`/public/join/:code`, `/public/waitlist-status/:token`)이고, 웹은 `/join/[code]`, `/join/kakao`, `/waitlist/[token]`이다.
- 카카오 확인은 `KAKAO_REST_API_KEY`(api)와 `NEXT_PUBLIC_KAKAO_REST_API_KEY`(web)가 **둘 다** 있어야 켜진다. 없으면 확인 없이 받고 `kakaoVerified = false`로 둔다. 설정은 `KakaoLoginSetup.md`를 따른다.
- 신청용 토큰은 `JWT_SECRET`으로 서명한 30분짜리 HMAC이다. 신청 API는 IP당 분당 10번까지라, 로컬 검증 스크립트는 호출 사이에 간격을 둔다.
- 동의 문구를 바꾸면 `JOIN_CONSENT_VERSION`과 `/join` 화면의 동의 목록을 함께 고친다.

### 대기자 B단계(순번대로 안내·타임표)
- 순번대로 안내(`SeatOffer.mode = SEQUENTIAL`)의 흐름
  - 대기자 전원을 `queueOrder` 순서로 수신자에 미리 만든다. 보낼 때는 한 명씩 `sentAt`·`expiresAt`을 채운다.
  - `advanceSequential`이 다음 순번으로 넘긴다. 부르는 곳은 세 군데다: 거절이나 수락 직후, 5분마다 도는 크론(`tick`), 강사가 타임 화면을 열 때(`slots`).
  - 보내기 전에 수신자를 조건부 갱신으로 먼저 잡는다. 그래서 동시에 불려도 한 사람에게 두 번 가지 않는다.
- 밤 10시~아침 8시에는 보내지 않는다. 응답 시간도 이 시간을 빼고 센다(`src/studio/seat-queue.ts`).
  - **`WAITLIST_QUIET_HOURS=off`는 화면 테스트(E2E)용이다. 운영에는 넣지 않는다.**
- 대기 순번은 `WaitlistEntry.sortAt` 순서다. 처음에는 등록 시각이고, ‘위로·아래로’를 누르면 바로 옆 사람과 값을 바꾼다. 마이그레이션에서 기존 대기자는 `createdAt` 값으로 채웠다.
- `Academy.seatOfferMode`와 `seatOfferHours`는 마지막으로 쓴 안내 방식이다. 다음 안내의 기본값이 된다.

### 대기자(빈자리 안내)
- ‘타임’은 반(`Class`)이고 정원은 `maxStudents`다. 빈자리 계산은 `src/studio/seats.ts`(`openSeats`)에 있다.
- 선착순은 `SeatOffer.remaining`을 `updateMany(... remaining > 0)`로 줄여서 지킨다. 트랜잭션 밖에서 남은 자리를 읽고 판단하지 않는다.
- 학부모 링크는 `/w/[token]`(웹), API는 `/public/seat-offers/:token`(호출 제한 있음)이다. `next.config.ts`의 학부모 앱 닫기와 상관없이 항상 열려 있다.
- 강사용 대기자 목록 응답에는 마지막 안내의 링크 토큰이 들어 있다(화면 테스트와 앞으로 만들 ‘링크 복사’용).

### 테스트와 CI
- **테스트 모드(mock)에서 9999로 끝나는 번호는 발송이 일부러 실패한다.** 실패 → 다시 보내기 흐름을 확인할 때 쓴다. 실제 원생 번호가 9999로 끝나도 테스트 모드에서는 실패로 보인다(실제 발송으로 바꾸면 해당 없음).
- CI(`.github/workflows/ci.yml`)는 push마다 타입 검사, 단위 테스트, 빌드, 화면 테스트를 돌린다. 실패하면 배포하지 않는다.
- 화면 테스트는 `apps/e2e`(Playwright)에 있다. 화면 문구나 라벨을 바꾸면 테스트도 같이 고친다. 사용자가 보는 글자로 요소를 찾기 때문이다.
- 로컬에서는 API·웹을 빌드한 뒤 `pnpm --filter @edupick/e2e test`를 실행한다. 이미 떠 있는 서버가 있으면 그 서버를 쓴다. 이때 API의 `WEB_BASE_URL`이 웹 주소(3100)와 같아야 결제 링크 테스트가 통과한다.

### 코드
- 강사 도구 API는 `apps/api/src/studio/`, 발송은 `apps/api/src/messaging/`에 있다. 화면은 `apps/web/src/app/(teacher)/studio/{roster,billing,notice}`, `apps/web/src/app/(parent)/(link)/pay/[token]`이다.
- 모든 studio API는 `AcademyAccessService`로 권한을 확인한다(학원 관리자·관리자·강사). 새 API를 만들 때도 `access.assert`를 거쳐야 한다.
- 결제 안내 페이지(`/v1/public/invoices/:token`)는 인증이 없다. 학부모 연락처 같은 개인정보는 응답에 넣지 않는다.
- 알림톡 템플릿 문구는 `message-templates.ts`의 `ALIMTALK_TEMPLATE_BODIES`와 **글자 하나까지 같아야** 한다. 문구를 고치면 카카오 검수를 다시 받아야 한다.
- 예전 알림 스케줄러(cron)는 아직 돌아간다. 정리 대상이다.

## 5. 다음 할 일

### ⚠️ 실제 학원 받기 전에 꼭
- 운영 api의 `ADMIN_2FA=off`를 지워 운영자 2단계 인증을 켠다(`railway variables --service api --remove ADMIN_2FA` 또는 대시보드에서 삭제 → 재시작). 그 전에 SMTP(메일) 또는 솔라피(문자)가 들어가 있어야 인증번호를 받을 수 있다.
- 실제 발송 전환 전 테스트 계정 2개 지우기(아래 ‘직접 해야 하는 일’).

### ▶ 다음에 시작할 곳 (2026-12-03 갱신)
**2026-12-03 추가**: 요금제·차량 카톡 전환과 11-30 미배포분을 모두 운영에 배포했다. 남은 것(대표님):
- ~~카카오 개발자 콘솔: 카카오맵 사용 설정, 도메인 등록~~ → 2026-12-03 끝. 운영 web `NEXT_PUBLIC_KAKAO_JS_KEY`, api `KAKAO_REST_API_KEY` 들어감. 지도·주소 좌표 확인함. 카카오 **로그인**은 web에 `NEXT_PUBLIC_KAKAO_REST_API_KEY`와 콘솔 Redirect URI(`/kakao/callback`)를 넣어야 켜진다(지금은 ‘카카오로 로그인할 수 없어요’ 안내).
- 알림톡 템플릿 검수 목록이 14개로 바뀌었다(`AlimtalkTemplates.md`: 차량 4개, `SHUTTLE_SETUP` 없앰). 2026-12-03 저녁 원장 이용료 5개를 더해 19개.
- ~~요금제 이름~~ → 2026-12-03 확정: **에듀픽 / 에듀픽 셔틀 / 에듀픽 케어**(`lib/plans.ts`의 `label`·`badge`). 서비스명은 에듀픽 유지.
- **요금 금액·청구·결제**: 아래 ‘요금제 다음 단계’ 1→2→3 순서로 나눠 만든다. **1·2단계는 2026-12-03 만들어 운영에 배포했다**, 3단계(카드 자동 결제)는 PG 계약 뒤.

### 요금제 다음 단계: 요금 금액 → 청구 → 결제 (2026-12-03 기록)
**2026-12-03 저녁: 1·2단계를 만들었다(같은 날 밤 운영 배포).** 결정: 에듀픽 29,000원 / 에듀픽 셔틀 59,000원(월, 부가세 별도), 원생 수와 무관한 정액, 첫 30일 무료. 납부일 = 청구일 + 7일, 유예 7일 뒤 셔틀 → 기본. 요금제 변경은 다음 청구부터.
- 요금표: `apps/api/src/subscription/pricing.ts` **한 곳**(웹은 `GET /pricing`). 날짜 규칙: `subscription-rules.ts`(테스트 `test/subscription-rules.spec.ts`).
- 모델: `AcademySubscription`(학원당 하나, 체험 학원 없음), `PlatformInvoice`(학원 이름·사업자번호를 적어 두고 학원이 지워져도 5년 남김). 마이그레이션 `20261203120000_platform_billing`. 구독은 처음 볼 때·매일 9시 작업 때 만든다 → **배포한 날부터 기존 학원도 30일 체험**.
- `.test`·`.local` 이메일 원장 학원은 자동으로 무료(customPrice 0, 청구서 없음). 파일럿 학원 무료·할인은 운영자 학원 상세 ‘이용료 → 고치기’.
- 입금 계좌는 api 환경 변수 `PLATFORM_BANK_NAME`·`PLATFORM_BANK_ACCOUNT`·`PLATFORM_BANK_HOLDER`(없으면 화면에 ‘계좌 준비 중’). 원장 안내는 `notifyOwner`: **학원 관리자 휴대폰 알림톡(승인 전·실패면 문자)** + 가입 이메일, 둘 다 없으면 운영자 메일. 템플릿 `PLATFORM_*` 5개(`ALIMTALK_TEMPLATE_PLATFORM_*` 변수), 종류 `MessageKind.PLATFORM`은 하루 50건 한도·학원 발송 기록·사용 지표에서 뺀다. 같은 안내는 `trialNoticeAt`·`overdueNotifiedAt`·`finalNoticeAt`으로 한 번만.
- 세금계산서는 운영자가 홈택스 등에서 직접 발행하고 운영자 화면에서 ‘발행 표시’.
- **대표님 결정(2026-12-03)**: 파일럿 학원은 따로 두지 않는다(모두 30일 무료 뒤 유료). 입금 계좌·해지·환불 문구·약관 시행일은 지금대로 두고 **§5 ‘서비스 시작 전 마지막 점검’**에서 꼭 확인한다. 약관상 요금은 30일 전에 알려야 해서 30일 체험이 그 기간을 겸한다.

(아래는 처음 계획이다.) 지금은 요금제 **기능 차등만** 있다(에듀픽 셔틀이 아니면 차량이 잠김). 돈은 오가지 않고, 신청이 오면 운영자가 손으로 요금제를 바꾼다. 세 단계로 나눠 만든다. 각 단계는 따로 배포해도 된다.

**1단계 — 요금 금액(정하고 보여 주기)**
- 대표님이 정할 것: 요금제별 월 요금(부가세 포함/별도 표기), 원생 수에 따라 달라지는지(구간제), 첫 달 무료·체험 기간, 연간 결제 할인 여부, 파일럿 학원 가격.
- 참고 숫자: 차량 카톡은 건당 약 14원, 원생 한 명이 한 번 탈 때 최대 3건. 차량 화면의 ‘이번 달 차량 카톡’·‘운행 한 번 최대 n건’으로 실제 사용량을 볼 수 있다. 에듀픽 셔틀 요금은 이 비용을 덮어야 한다.
- 만들 것: 요금을 서버 한 곳(`studio/plan.ts` 옆 요금표)에 두고, 신청 화면(`PlanUpsell`)·계정 화면 ‘요금제’에 금액 표시. 이용약관·요금 안내 페이지에 요금과 환불 기준.

**2단계 — 청구(누가 언제 얼마를 내야 하는지 기록)**
- 학원→학부모 청구(`Invoice`)와 섞지 않는다. 새 모델: 학원 구독(`AcademySubscription`: 요금제, 상태 체험/이용 중/미납/해지, 이번 기간 시작·끝, 금액)과 월별 플랫폼 청구서(`PlatformInvoice`: 기간, 금액, 상태, 입금 확인).
- 요금제를 올리면 다음 달부터 청구할지, 일할 계산할지 정한다(처음엔 ‘다음 청구부터’가 단순).
- 미납 규칙: 납부일 + 유예 기간(예: 7일) 뒤 에듀픽으로 내림(차량 잠김, 노선·기록은 남김). 내리기 전 원장에게 메일·알림톡 안내.
- 운영자 화면: 구독·청구 목록, 입금 확인(처음엔 계좌이체 + 세금계산서 수동 발행으로 시작 가능), 요금제 변경 기록과 연결.

**3단계 — 결제(자동 결제)**
- 포트원 정기결제(빌링키): 원장이 카드를 등록하면 매달 자동 결제. PG사 정기결제 심사·계약이 먼저 필요하다(대표님).
- 서버: 결제 결과 웹훅 검증, 실패 시 재시도와 2단계 미납 규칙 연결, 영수증·카드 변경·해지.
- 사업자 원장에게 전자세금계산서 발행 방법(PG 연동 또는 수동)을 정한다.
- 약관·개인정보처리방침에 결제 정보 처리(PG사 위탁) 추가.

#### (2026-11-30 마감 때 적은 순서)
(아래는 11-30에 적은 순서다. 2번 배포는 2026-12-03에 끝났다.)
1. **운영자 메일(SMTP) 넣기**: Gmail 앱 비밀번호를 대표님이 직접 넣는다(`! railway variables --service api --set SMTP_HOST=smtp.gmail.com --set SMTP_PORT=465 --set SMTP_USER=… --set SMTP_PASS=… --skip-deploys`). 비밀번호는 대화·문서에 남기지 않는다. Gmail을 쓰면 개인정보처리방침 처리 위탁에 Google을 더한다.
2. **api·web 배포**(대표님 승인 뒤): `railway up --service api --detach` → `railway up --service web --detach`. 배포하면 운영자 화면에 휴대폰 인증이 걸린다. 확인할 것: 운영자 로그인 인증번호, 새 학원 가입 → 마법사 → 홈 ‘새 학원’ 안내 → 운영자 ‘새 학원 확인’, 체험 학원 만들기.
3. 그다음: 알림톡 템플릿 12개 검수 신청(`AlimtalkTemplates.md`), `NTS_API_KEY`, 온보딩 3단계(가입 휴대폰 인증, 솔라피 연결 뒤), ~~퍼널 지표~~(2026-12-03 운영자 파일럿 지표 아래 ‘가입 퍼널’).

**지난 시작점(2026-11-29)에서 남은 것**: 웹 푸시는 실기기에서 확인했다(2026-11-30). 아래 2·3번은 아직이다.
1. ~~**웹 푸시 실제 휴대폰 확인**~~(완료): 운영 키는 적용·검증을 마쳤지만 구독은 아직 0건이다. `test-accounts.local.md`의 시험용 학부모 링크를 휴대폰으로 열어 ‘알림 받기’ → ‘알림 시험’을 한다(iPhone은 Safari → 홈 화면에 추가 → 홈 화면 아이콘으로 열기). 그다음 같은 파일의 차량 안내 링크로 들어가 그 원생의 ‘탔어요’를 눌러 실제 알림이 오는지 본다. 안 오면 api 로그의 `PushService` 오류부터 본다.
2. **`VAPID_SUBJECT` 넣기(선택)**: api에 운영 연락처(`mailto:…`)를 넣는다. 지금은 기본값 `https://edupick.app`(우리 주소 아님)을 쓴다. 키 두 개는 바꾸지 않는다.
3. **운영 데모 다시 만들기 여부 결정**: 운영 체험 학원은 아직 예전 데모(납부일 ‘모두 같은 날’)다. 태권도·발레를 ‘원생마다 시작일’로 바꿀지, `demo-seed`로 다시 만들지 정한다(‘납부 전’ 시연용).
4. 그다음은 아래 ‘직접 해야 하는 일’·‘개발’ 순서대로.

**운영 정책 문서**: `docs/dev-log/2026-11-29_운영정책.docx`(2026-11-30 고침: ‘학원 관리자’, 학원 등록·합류 요청, 새 학원 하루 50건, 차량 카톡 보완, 체험 학원 만들기, 운영자 접근·보관 기간, 15장 운영팀 지원과 운영자 화면). 정책(역할, 납부, 메시지, 휴강 등)을 바꾸면 이 문서와 `docs/design/ProductRules.md`를 함께 고친다.

### 서비스 시작 전 마지막 점검(꼭 확인)
실제 학원에 유료로 서비스하기 직전에 아래를 **하나씩 확인하고 지운다**(2026-12-03 대표님 결정: 지금은 두고, 서비스 직전에 정한다).
1. **에듀픽 입금 계좌**: 운영 api에 `PLATFORM_BANK_NAME`·`PLATFORM_BANK_ACCOUNT`·`PLATFORM_BANK_HOLDER`를 넣는다. 없으면 원장 화면에 ‘계좌 준비 중’이 보이고 이용료를 받을 수 없다. 첫 청구(체험 30일 끝) 전에 꼭 넣는다.
2. **해지·환불 문구**: `/pricing`(`components/marketing/PriceTable.tsx`)과 이용약관 ‘이용 요금’ 조항, 운영 정책 Word 16.5. 지금은 초안(청구일부터 7일 안 해지 + 그 기간 발송 0건이면 전액 환불, 회사 잘못으로 못 쓴 날은 일할 환불, 그 밖에는 환불 없음) 그대로 둔다.
3. **약관 시행일**: 지금 `2026-12-03`(web `lib/company.ts`, api `auth/terms.ts`의 `TERMS_VERSION`). 실제 서비스 시작일로 맞출지 정한다. 바꾸면 두 곳을 같이 바꾼다. 약관상 요금은 30일 전에 알려야 하므로, 이미 가입한 학원은 이용료 배포일부터 30일 체험이 그 안내 기간이 된다.
- 파일럿 학원(무료·할인)은 **따로 두지 않는다**(2026-12-03 결정): 모든 학원이 첫 30일 무료 뒤 유료. 필요하면 운영자 학원 상세 ‘이용료 → 고치기’로 학원 가격을 바꿀 수 있다.
4. **결제 링크로 형제 정보까지 보이는 것**(2026-12-03 학부모 페이지): 결제 안내에 ‘학원 소식·납부 내역 보기’가 생겨 결제 링크 하나로 형제의 납부 내역·공지까지 볼 수 있다(링크는 추측할 수 없고 검색에 안 잡히지만, 링크가 남에게 넘어가면 보이는 정보가 전보다 많다). 그대로 둘지, 결제 안내에서는 링크를 빼고 강사가 따로 보내게 할지, 형제는 따로 보이게 할지 정한다. 코드: `getPublicInvoice`의 `familyPath`, `FamilyService.family`의 `familyOf`.
5. **공지 카톡에 학부모 페이지 버튼을 넣을지**: 지금 공지(`NOTICE`) 알림톡에는 버튼이 없다. 넣으려면 템플릿 문구·버튼이 바뀌므로 **알림톡 검수 신청 전에** 정한다(`message-templates.ts`, `AlimtalkTemplates.md`).
- 함께 볼 것: 원장 알림톡 템플릿 5개 검수(승인 전에는 문자), 운영 `ADMIN_2FA=off` 지우기, 체험용 테스트 계정 지우기(아래).

### 직접 해야 하는 일
단계별 안내는 **`docs/dev-log/PilotPrepGuide.md`**에 있다. 순서는 아래와 같다.
1. 사업자 정보 → 약관·방침 빈칸(`lib/company.ts`)
2. 솔라피
3. 도메인
4. 카카오 채널·템플릿
5. Sentry
6. 파일럿 강사 섭외

**실제 발송(`MESSAGING_PROVIDER=solapi`)으로 바꾸기 전에 체험용 테스트 계정 2개를 꼭 지운다.** 가짜 학부모 번호가 들어 있다. 계정 목록은 `test-accounts.local.md`에 있다.

### 개발
단계별 계획은 **`docs/dev-log/2026-11-28_개발현황과확장계획.md`**에 있다. 1차 타겟은 타임제 소규모 스포츠로 정했다. 대기자 A단계는 운영에 배포했고, 다음 스포츠 기능(추가 청구, 휴강 공지, 대기 B·C, 차량)은 `2026-11-28_스포츠기능개발계획.md`의 순서를 따른다. 당장 할 일은 아래와 같다.
1. 솔라피 키가 들어오면 실제 발송을 확인한다. 확인할 것은 청구 안내, 결제 안내 링크, 비밀번호 재설정 인증번호다. 지금까지는 가짜 응답으로만 테스트했다.
   - **솔라피 연결 뒤 정할 일(2026-12-03 대표님)**: 학원별 발신번호를 할지, 에듀픽 대표 번호를 그대로 쓸지. 지금은 모든 문자가 대표 번호 하나로 나가 학부모 답장이 학원에 닿지 않는다(메시지 첫 줄 `[학원명]`으로 학원은 구분됨). 학원 번호로 보내려면 학원마다 통신서비스 이용증명원으로 솔라피에 발신번호를 등록해야 하고, 학원 설정에 발신번호와 등록 상태를 두고 `SolapiMessageProvider`의 `from`을 학원별로 바꾼다.
2. 실제 iPhone·안드로이드 기기로 전체 흐름을 점검한다. WebKit 에뮬레이션 점검은 끝났다.
3. 운영 api에 `KAKAO_REST_API_KEY`(또는 네이버 지도 키)를 넣으면 학원 좌표가 자동으로 찾아진다. 지금은 기본 좌표로 저장된다.
4. 다음 단계 계획은 `2026-11-28_개발현황과확장계획.md`의 1단계(파일럿 운영)를 따른다.

장기 확장 계획(카드결제, 출결, 구독 요금제, 탐색 재개 등)은 진행 보고서(`docs/dev-log/2026-11-28_진행보고.docx`) 8장에 정리해 두었다.
