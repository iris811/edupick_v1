#!/bin/sh
# 운영 DB를 통째로 내보내(pg_dump) 저장 버킷에 올리고, 보관 기간이 지난 백업을 지운다.
# 필요한 환경 변수:
#   DATABASE_URL            백업할 DB
#   S3_BUCKET, S3_ENDPOINT  저장 버킷 이름과 주소
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
#   S3_URL_STYLE            path | virtual (버킷 설정에 따름, 기본 virtual)
#   RETENTION_DAYS          보관 일수(기본 30)
#   ALERT_URL               (선택) 실패 시 알릴 주소. API의 /v1/client-errors를 쓰면 Sentry로 간다
set -eu

: "${DATABASE_URL:?DATABASE_URL이 필요합니다}"
: "${S3_BUCKET:?S3_BUCKET이 필요합니다}"
: "${S3_ENDPOINT:?S3_ENDPOINT가 필요합니다}"
: "${AWS_ACCESS_KEY_ID:?AWS_ACCESS_KEY_ID가 필요합니다}"
: "${AWS_SECRET_ACCESS_KEY:?AWS_SECRET_ACCESS_KEY가 필요합니다}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"
if [ "${S3_URL_STYLE:-virtual}" = "path" ]; then
  aws configure set default.s3.addressing_style path
fi

STEP="준비"
notify() {
  echo "백업 실패: $STEP" >&2
  if [ -n "${ALERT_URL:-}" ]; then
    curl -s -m 10 -X POST "$ALERT_URL" -H 'Content-Type: application/json' \
      -d "{\"message\":\"DB 백업 실패: $STEP\",\"url\":\"db-backup\"}" >/dev/null || true
  fi
}
# 어느 단계에서든 0이 아닌 값으로 끝나면 알린다. 크론 실행 기록에도 실패로 남는다
trap 'rc=$?; if [ "$rc" -ne 0 ]; then notify; fi' EXIT

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
KEY="daily/edupick-$STAMP.dump"
FILE="/tmp/edupick-$STAMP.dump"
echo "백업 시작: $STAMP"

STEP="pg_dump"
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges --file="$FILE"

# 받은 파일이 정상적인 덤프인지 목록을 읽어 확인한다
STEP="덤프 확인"
TABLES=$(pg_restore --list "$FILE" | grep -c " TABLE DATA " || true)
if [ "$TABLES" -eq 0 ]; then
  echo "덤프에 테이블 데이터가 없습니다" >&2
  exit 1
fi
SIZE=$(wc -c < "$FILE")

STEP="업로드"
aws s3 cp "$FILE" "s3://$S3_BUCKET/$KEY" --endpoint-url "$S3_ENDPOINT" --only-show-errors
rm -f "$FILE"
echo "올림: $KEY (${SIZE}바이트, 테이블 ${TABLES}개)"

# 보관 기간이 지난 백업 지우기(파일 이름의 날짜 기준)
STEP="오래된 백업 정리"
CUTOFF=$(date -u -d "@$(( $(date +%s) - RETENTION_DAYS * 86400 ))" +%Y%m%d)
aws s3 ls "s3://$S3_BUCKET/daily/" --endpoint-url "$S3_ENDPOINT" | awk '{print $4}' | while read -r name; do
  day=$(echo "$name" | sed -n 's/^edupick-\([0-9]\{8\}\)T.*/\1/p')
  if [ -n "$day" ] && [ "$day" -lt "$CUTOFF" ]; then
    aws s3 rm "s3://$S3_BUCKET/daily/$name" --endpoint-url "$S3_ENDPOINT" --only-show-errors
    echo "지움(보관 기간 지남): $name"
  fi
done

echo "백업 완료"
