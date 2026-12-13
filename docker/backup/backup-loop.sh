#!/bin/sh
# Runs inside the backup container: a backup every day at BACKUP_HOUR (Kabul time, default 02),
# and a restore test right after the backup on RESTORE_TEST_WEEKDAY (1 = Monday … 7 = Sunday, default 5 = Friday).
set -eu
export TZ="${TZ:-Asia/Kabul}"
HOUR="${BACKUP_HOUR:-02}"
TEST_DAY="${RESTORE_TEST_WEEKDAY:-5}"

echo "[backup-loop] daily backup at $HOUR:00 $TZ; restore test on weekday $TEST_DAY"
while true; do
  now=$(date +%s)
  next=$(date -d "$(date +%Y-%m-%d) $HOUR:00:00" +%s 2>/dev/null || date -D "%Y-%m-%d %H:%M:%S" -d "$(date +%Y-%m-%d) $HOUR:00:00" +%s)
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  if /usr/local/bin/backup.sh; then
    [ "$(date +%u)" = "$TEST_DAY" ] && /usr/local/bin/restore-test.sh || true
  else
    echo "[backup-loop] backup FAILED at $(date)" >&2
  fi
done
