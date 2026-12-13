#!/bin/sh
# Daily PostgreSQL backup (master prompt C3/Part E): a compressed custom-format dump, a SHA-256 checksum,
# an off-server copy to S3-compatible storage, and local retention.
#
# Needs:  DATABASE_URL                      postgresql://user:pass@host:5432/dockter
# Optional:
#   BACKUP_DIR=/backups                      where dumps are written
#   BACKUP_KEEP_DAYS=14                      local retention
#   BACKUP_S3_BUCKET, BACKUP_S3_ENDPOINT     off-server copy (aws-cli; endpoint for non-AWS S3 such as R2/Wasabi/MinIO)
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_DEFAULT_REGION
set -eu

: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/dockter-$STAMP.dump"

mkdir -p "$BACKUP_DIR"
echo "[backup] dumping database to $FILE"
# -Fc: compressed custom format (restorable table by table with pg_restore); --no-owner: restores into any role.
pg_dump --format=custom --compress=9 --no-owner --no-privileges --file="$FILE.part" "$DATABASE_URL"
mv "$FILE.part" "$FILE"
( cd "$BACKUP_DIR" && sha256sum "$(basename "$FILE")" > "$(basename "$FILE").sha256" )
echo "[backup] $(du -h "$FILE" | cut -f1) written"

if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
  ENDPOINT=""
  [ -n "${BACKUP_S3_ENDPOINT:-}" ] && ENDPOINT="--endpoint-url $BACKUP_S3_ENDPOINT"
  echo "[backup] copying off-server to s3://$BACKUP_S3_BUCKET/"
  # shellcheck disable=SC2086
  aws $ENDPOINT s3 cp "$FILE" "s3://$BACKUP_S3_BUCKET/postgres/$(basename "$FILE")" --only-show-errors
  # shellcheck disable=SC2086
  aws $ENDPOINT s3 cp "$FILE.sha256" "s3://$BACKUP_S3_BUCKET/postgres/$(basename "$FILE").sha256" --only-show-errors
else
  echo "[backup] WARNING: BACKUP_S3_BUCKET is not set — the backup exists on this server only"
fi

# Local retention (keep the off-server bucket's own lifecycle rule for long-term copies).
find "$BACKUP_DIR" -name 'dockter-*.dump*' -type f -mtime +"$KEEP_DAYS" -print -delete || true
echo "[backup] done: $FILE"
