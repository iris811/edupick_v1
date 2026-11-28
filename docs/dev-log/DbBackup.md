# 운영 DB 백업과 복구

> 작성: 2026-11-28 · 코드: `ops/db-backup/` · 2026-11-28 복구 연습 성공

## 구성

| 항목 | 내용 |
|---|---|
| 방식 | 매일 `pg_dump`로 DB 전체를 내보내 저장 버킷에 올린다(직접 만든 백업) |
| 실행 | Railway 크론 서비스 **db-backup**, 매일 **03:30(한국 시간)** = UTC `30 18 * * *` |
| 저장 | Railway 저장 버킷 **edupick-db-backups**(싱가포르), `daily/edupick-YYYYMMDDTHHMMSSZ.dump` |
| 보관 | **30일**(`RETENTION_DAYS`). 백업할 때 30일 지난 파일을 지운다 |
| 확인 | 올리기 전에 덤프 파일을 읽어 테이블 데이터가 있는지 확인한다 |
| 실패 알림 | 실패하면 크론 실행 기록에 실패로 남고, API의 `/v1/client-errors`로 알린다. Sentry를 켜면 메일로 온다 |
| 비용 | 버킷 저장 용량만큼. 지금 백업 하나가 약 70KB라 거의 0원이다 |

Railway의 내장 백업(자동 스냅샷, 시점 복구)은 Pro 요금제에서만 된다. 나중에 Pro로 올리면 내장 백업을 함께 켜는 것이 좋다(`railway postgres pitr schedule set --daily --weekly`).

## 서비스 변수 (db-backup)

| 변수 | 값 |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `S3_BUCKET`, `S3_ENDPOINT`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_URL_STYLE`, `AWS_DEFAULT_REGION` | 버킷 자격 증명(`railway bucket credentials --bucket edupick-db-backups`) |
| `RAILWAY_DOCKERFILE_PATH` | `ops/db-backup/Dockerfile` |
| `RETENTION_DAYS` | `30` |
| `ALERT_URL` | API의 `/v1/client-errors` 주소 |

**버킷 자격 증명을 새로 발급하면(reset) 이 변수들도 함께 바꿔야 한다.**

## 자주 쓰는 명령

```bash
railway cron list --service db-backup          # 최근 실행 기록과 다음 실행 시각
railway cron run --service db-backup --yes     # 지금 한 번 백업(큰 작업 직전에 쓴다)
railway logs --service db-backup               # 실행 로그(올린 파일 이름, 크기)
```

**DB 구조를 바꾸는 배포(마이그레이션) 직전에는 `cron run`으로 백업을 한 번 받아 두자.**

## 복구 절차

**운영 DB에 바로 덮어쓰지 않는다.** 새 DB에 먼저 복구하고, 확인한 뒤 바꾼다.

1. **백업 고르기**: 최근 백업은 자동으로 고른다. 특정 날짜가 필요하면 `aws s3 ls`로 목록을 본다.
2. **새 DB에 복구** — 로컬에서 하는 방법(2026-11-28 연습한 방법):
   ```bash
   # 버킷 자격 증명을 환경 변수로 넣는다(화면에 출력하지 않는다)
   docker build -f ops/db-backup/Dockerfile -t edupick-db-backup .
   docker run -d --name restore-check -e POSTGRES_PASSWORD=<임시 비밀번호> -e POSTGRES_DB=check -p 5440:5432 postgres:18-alpine
   MSYS_NO_PATHCONV=1 docker run --rm -e S3_BUCKET -e S3_ENDPOINT -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY \
     -e TARGET_DATABASE_URL=postgresql://postgres:<임시 비밀번호>@host.docker.internal:5440/check \
     --entrypoint /app/restore.sh edupick-db-backup [백업 파일 이름]
   ```
   - Windows Git Bash에서는 `MSYS_NO_PATHCONV=1`이 필요하다.
   - Railway 안에서 복구하려면 새 Postgres 서비스를 추가하고, db-backup 서비스에서 `TARGET_DATABASE_URL`을 그 DB로 주고 `/app/restore.sh`를 실행한다.
3. **확인**: 사용자, 학원, 원생, 청구서 수와 최근 마이그레이션 이름(`_prisma_migrations`)을 본다.
4. **바꾸기**(실제 사고 때만): api 서비스의 `DATABASE_URL`을 복구한 DB로 바꾸고 다시 배포한다. 원래 DB는 원인을 파악할 때까지 지우지 않는다.

## 복구 연습 기록

| 날짜 | 백업 | 결과 |
|---|---|---|
| 2026-11-28 | `edupick-20261128T082426Z.dump`(69KB, 테이블 23개) | 로컬 PostgreSQL 18에 복구 성공. 사용자 2, 학원 1, 원생 6, 청구서 5, 공지 1, 최근 마이그레이션까지 운영과 같음 |

파일럿 중에는 **한 달에 한 번** 복구 연습을 하고 이 표에 적는다.
