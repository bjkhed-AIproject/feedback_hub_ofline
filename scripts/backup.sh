#!/bin/sh
# Backs up the FeedbackHub database with pg_dump, then repeats every
# BACKUP_INTERVAL_SECONDS. Backups older than BACKUP_KEEP_DAYS are deleted.
# With the argument "once" it makes one backup and exits.
# Connection settings come from PGHOST, PGUSER, PGPASSWORD and PGDATABASE.
set -eu

BACKUP_DIR=/backups
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
BACKUP_INTERVAL_SECONDS="${BACKUP_INTERVAL_SECONDS:-86400}"

backup() {
  stamp=$(date -u +%Y-%m-%d_%H%M%S)
  final="$BACKUP_DIR/feedbackhub_${stamp}.dump"
  # Written under another name first, so a half-written file never looks like a backup.
  partial="$BACKUP_DIR/.feedbackhub_${stamp}.partial"
  if pg_dump --format=custom --file="$partial"; then
    mv "$partial" "$final"
    echo "Backup written: $(basename "$final") ($(du -h "$final" | cut -f1))"
    find "$BACKUP_DIR" -name 'feedbackhub_*.dump' -mtime +"$BACKUP_KEEP_DAYS" -print -delete |
      sed 's|.*/|Deleted old backup: |'
  else
    rm -f "$partial"
    echo "Backup FAILED at $stamp" >&2
    return 1
  fi
}

if [ "${1:-}" = "once" ]; then
  backup
  exit
fi

while true; do
  # A failed backup is retried at the next interval rather than stopping the loop.
  backup || true
  sleep "$BACKUP_INTERVAL_SECONDS"
done
