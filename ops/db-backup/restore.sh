#!/bin/sh
# 저장 버킷의 백업을 받아 대상 DB에 복구한다.
# 사용: TARGET_DATABASE_URL=... ./restore.sh [백업 이름]   (이름을 빼면 가장 최근 백업)
# 필요한 환경 변수: TARGET_DATABASE_URL, S3_BUCKET, S3_ENDPOINT, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, (선택) S3_URL_STYLE
#
# 주의: 대상 DB의 같은 이름 테이블을 지우고 다시 만든다(--clean).
#       운영 DB에 바로 복구하지 말고, 먼저 새 DB에 복구해 확인한 뒤 바꾼다(docs/dev-log/DbBackup.md).
set -eu

: "${TARGET_DATABASE_URL:?TARGET_DATABASE_URL이 필요합니다}"
: "${S3_BUCKET:?}" "${S3_ENDPOINT:?}" "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"
[ "${S3_URL_STYLE:-virtual}" = "path" ] && aws configure set default.s3.addressing_style path

NAME="${1:-}"
if [ -z "$NAME" ]; then
  NAME=$(aws s3 ls "s3://$S3_BUCKET/daily/" --endpoint-url "$S3_ENDPOINT" | awk '{print $4}' | grep '^edupick-' | sort | tail -n 1)
fi
[ -n "$NAME" ] || { echo "백업이 없습니다" >&2; exit 1; }

FILE="/tmp/$NAME"
echo "받는 중: $NAME"
aws s3 cp "s3://$S3_BUCKET/daily/$NAME" "$FILE" --endpoint-url "$S3_ENDPOINT" --only-show-errors

echo "복구 중 → 대상 DB"
pg_restore --dbname="$TARGET_DATABASE_URL" --clean --if-exists --no-owner --no-privileges "$FILE"
rm -f "$FILE"
echo "복구 완료: $NAME"
