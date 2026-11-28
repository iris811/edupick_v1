# 운영 DB 백업 작업용 이미지 (Railway 크론 서비스 db-backup)
# pg_dump는 서버보다 같거나 새 버전이어야 한다. Railway Postgres 템플릿이 18이라 18 클라이언트를 쓴다.
FROM postgres:18-alpine

RUN apk add --no-cache aws-cli curl

WORKDIR /app
COPY ops/db-backup/backup.sh ops/db-backup/restore.sh ./
# Windows에서 CRLF로 바뀐 줄바꿈을 되돌린다
RUN sed -i 's/\r$//' backup.sh restore.sh && chmod +x backup.sh restore.sh

# 크론으로 한 번 실행하고 끝난다(열린 연결 없이 종료해야 다음 실행이 건너뛰어지지 않는다)
CMD ["/app/backup.sh"]
