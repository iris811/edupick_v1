# 개발 인수인계 메모

> 마지막 갱신: 2026-11-28 · 다음에 개발을 다시 시작할 때 이 문서부터 읽는다. 날짜별 기록은 같은 폴더의 `YYYY-MM-DD.md`, 기록 규칙은 `README.md`.

## 1. 지금 어디까지 왔나

- **방향**: 강사 혼자서도 쓰는 ‘공지 + 수납 + 알림톡’ 도구로 범위를 좁혔다. 결정 배경은 `docs/DecisionLog.md` 9장에 있다.
- **완료**: 원생 명단, 월 수납(계좌이체), 공지 발송, 학부모 결제 안내 페이지, 발송 추상화(mock/솔라피)를 만들었다. Railway 운영 배포까지 마쳤다.
- **발송**: 아직 테스트 모드(`MESSAGING_PROVIDER=mock`)라 실제 문자는 나가지 않는다.
- **진행 보고서**: `docs/dev-log/2026-11-28_진행보고.docx`

| 화면 | 주소 |
|---|---|
| 원생 명단 | `/studio/roster` |
| 월 수납 (청구·입금확인·독촉·계좌) | `/studio/billing` |
| 공지 보내기 | `/studio/notice` |
| 학부모 결제 안내 (로그인 없음) | `/pay/[token]` |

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

- 프로젝트 이름은 `edupick`, 환경은 `production`, 지역은 미국 동부 `iad`다.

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
| api, web | `RAILWAY_DOCKERFILE_PATH` | 각 서비스의 Dockerfile 경로 |
| web | `NEXT_PUBLIC_API_URL` | `https://api-production-2db62fae.up.railway.app/v1` |

## 4. 알아 둘 함정

### 배포
- **`railway up`은 `.gitignore`를 따른다.** 예전에는 `images/` 규칙이 `apps/web/images`까지 막아서 웹 빌드가 실패했다. 지금은 `/images/`(루트 폴더만)로 고쳐 두었다. 새 ignore 규칙을 넣을 때는 앞에 `/`를 붙일지 따져 볼 것.
- **`NEXT_PUBLIC_*` 값은 빌드할 때 번들에 들어간다.** API 주소를 바꾸면 변수만 바꿔서는 안 되고 웹을 다시 빌드·배포해야 한다.
- **`.dockerignore`는 `**/node_modules` 형태로 써야 한다.** `node_modules`만 쓰면 루트 폴더에만 적용된다. 그러면 Windows에서 pnpm 링크 파일 때문에 빌드 컨텍스트 전송이 실패한다.
- **API 이미지는 Debian(bookworm-slim) 기반이다.** Prisma `binaryTargets`가 `debian-openssl-3.0.x`라서 alpine으로 바꾸면 실행 중에 깨진다.
- **API는 시작할 때 `prisma migrate deploy`를 실행한다.** 마이그레이션은 반드시 `prisma migrate dev`로 만들어 커밋한 뒤 배포한다.

### 운영 DB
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
- Chrome 확장(Claude in Chrome)이 연결되지 않아 화면을 눈으로 확인하지 못했다. 다음에는 확장 연결부터 확인한다.

### 코드
- 강사 도구 API는 `apps/api/src/studio/`, 발송은 `apps/api/src/messaging/`에 있다. 화면은 `apps/web/src/app/(app)/studio/{roster,billing,notice}`, `apps/web/src/app/pay/[token]`이다.
- 모든 studio API는 `academy.ownerId === 사용자 id`로 권한을 확인한다. 새 API를 만들 때도 `assertAcademy`를 거쳐야 한다.
- 결제 안내 페이지(`/v1/public/invoices/:token`)는 인증이 없다. 학부모 연락처 같은 개인정보는 응답에 넣지 않는다.
- 알림톡 템플릿 문구는 `message-templates.ts`의 `ALIMTALK_TEMPLATE_BODIES`와 **글자 하나까지 같아야** 한다. 문구를 고치면 카카오 검수를 다시 받아야 한다.
- 예전 화면(`/studio/students`, `/studio/payments`, `/studio/announcements`)은 메뉴에서만 빠졌고 코드는 남아 있다. 예전 알림 스케줄러(cron)도 아직 돌아간다.

## 5. 다음 할 일

### 직접 해야 하는 일
1. **솔라피 가입, 발신번호 등록, API 키 발급**. 그다음 Railway api 변수에 `MESSAGING_PROVIDER=solapi`와 `SOLAPI_*` 값을 넣는다. 자세한 절차는 `docs/dev-log/MessagingSetup.md`.
2. **카카오톡 채널 개설과 비즈니스 인증**.
3. **알림톡 템플릿 검수 신청**. 버튼 링크는 `https://<웹 도메인>/pay/#{토큰}`이다. 직접 산 도메인을 쓸 계획이면 **먼저 도메인을 연결한 뒤** 신청한다. 도메인이 바뀌면 다시 검수받아야 한다.
4. 파일럿 강사 3~5명 섭외.

### 개발
1. 실제 솔라피 키로 본인 번호에 1건 발송해서 확인한다. 지금까지는 가짜 응답으로만 테스트했다.
2. 운영 화면을 휴대폰으로 육안 점검한다.
3. Railway 지역을 아시아(싱가포르)로 옮긴다. 지금은 미국 동부라 한국에서 느릴 수 있다.
4. 학원 등록 때 주소로 좌표를 자동 입력한다. 지금은 위도·경도를 직접 입력하는 칸이 있고 기본값이 들어 있다.
5. 납부기한이 지난 미납 건 자동 독촉을 만든다. 학원별로 켜고 끌 수 있어야 한다.
6. 공개 결제 안내 API에 호출 횟수 제한을 둔다.
7. 예전 화면과 예전 알림 스케줄러를 정리한다. 저장소의 대용량 데이터(`apps/api/data` 약 23MB), 임시 파일, 로그 파일도 정리한다.

장기 확장 계획(카드결제, 출결, 구독 요금제, 탐색 재개 등)은 진행 보고서(`docs/dev-log/2026-11-28_진행보고.docx`) 8장에 정리해 두었다.
