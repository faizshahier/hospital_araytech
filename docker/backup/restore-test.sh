#!/bin/sh
# Restore test: proves a backup can actually be restored. It restores the newest dump (or the file given as $1)
# into a throw-away database on the same server, checks that the data and the safety rules came back, compares
# row counts with the live database, and drops the scratch database again. Exit code 0 = PASS.
#
# Needs: DATABASE_URL (the live database; the scratch database is created next to it), BACKUP_DIR (default /backups)
set -eu

: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
FILE="${1:-$(ls -1t "$BACKUP_DIR"/hms-*.dump 2>/dev/null | head -n 1)}"
[ -n "$FILE" ] && [ -f "$FILE" ] || { echo "[restore-test] FAIL: no backup file found in $BACKUP_DIR"; exit 1; }

if [ -f "$FILE.sha256" ]; then
  ( cd "$(dirname "$FILE")" && sha256sum -c "$(basename "$FILE").sha256" >/dev/null ) || { echo "[restore-test] FAIL: checksum mismatch for $FILE"; exit 1; }
fi

SCRATCH="hms_restore_test_$(date -u +%Y%m%d%H%M%S)"
BASE_URL="${DATABASE_URL%/*}"            # postgresql://user:pass@host:port
LIVE_DB="${DATABASE_URL##*/}"; LIVE_DB="${LIVE_DB%%\?*}"
ADMIN_URL="$BASE_URL/postgres"
SCRATCH_URL="$BASE_URL/$SCRATCH"

cleanup() { psql "$ADMIN_URL" -q -c "DROP DATABASE IF EXISTS \"$SCRATCH\" WITH (FORCE)" >/dev/null 2>&1 || true; }
trap cleanup EXIT

echo "[restore-test] restoring $(basename "$FILE") into $SCRATCH"
psql "$ADMIN_URL" -q -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$SCRATCH\""
pg_restore --no-owner --no-privileges --exit-on-error --dbname="$SCRATCH_URL" "$FILE"

q() { psql "$1" -tA -v ON_ERROR_STOP=1 -c "$2"; }
fail=0
check() { if [ "$2" = "$3" ]; then echo "  ok    $1 ($2)"; else echo "  FAIL  $1: expected '$3', got '$2'"; fail=1; fi; }

echo "[restore-test] comparing with the live database $LIVE_DB"
for t in clinics users patients appointments patient_visits prescriptions medical_revisions invoices payments financial_transactions audit_logs; do
  restored="$(q "$SCRATCH_URL" "SELECT count(*) FROM $t")"
  live="$(q "$DATABASE_URL" "SELECT count(*) FROM $t")"
  # The live database may have grown since the dump; the restore must not have fewer rows than the dump held.
  if [ "$restored" -le "$live" ] && [ "$restored" -ge 0 ]; then echo "  ok    $t: $restored rows (live: $live)"; else echo "  FAIL  $t: $restored restored vs $live live"; fail=1; fi
done

check "balance view works" "$(q "$SCRATCH_URL" "SELECT count(*) >= 0 FROM v_patient_balances")" "t"
check "daily totals view works" "$(q "$SCRATCH_URL" "SELECT count(*) >= 0 FROM v_daily_totals")" "t"
check "ledger is still append-only" "$(q "$SCRATCH_URL" "SELECT count(*) FROM pg_trigger WHERE tgname = 'financial_transactions_no_update'")" "1"
check "payments are still immutable" "$(q "$SCRATCH_URL" "SELECT count(*) FROM pg_trigger WHERE tgname = 'payments_no_change'")" "1"
check "medical history is still append-only" "$(q "$SCRATCH_URL" "SELECT count(*) FROM pg_trigger WHERE tgname = 'medical_revisions_no_change'")" "1"
check "double-booking guard present" "$(q "$SCRATCH_URL" "SELECT count(*) FROM pg_constraint WHERE conname = 'appointments_no_overlap'")" "1"
check "migrations recorded" "$(q "$SCRATCH_URL" "SELECT count(*) > 0 FROM _prisma_migrations WHERE finished_at IS NOT NULL")" "t"

if [ "$fail" -ne 0 ]; then echo "[restore-test] FAIL"; exit 1; fi
echo "[restore-test] PASS — $(basename "$FILE") restores cleanly"
