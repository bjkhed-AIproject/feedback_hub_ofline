# Backups

The `backup` service in `docker-compose.yml` saves the whole database when the
stack starts and then once a day. Backups older than 14 days are deleted.

| Setting | Default | Meaning |
|---|---|---|
| `BACKUP_DIR` | `./backups` | Folder on this computer that receives the backups |
| `BACKUP_KEEP_DAYS` | `14` | Days to keep each backup |

Backups contain customer names, emails and reviews. Keep them private, and
never commit them (`backups/` and `*.dump` are git-ignored).

## Keep a copy off this computer

A backup on the same disk does not survive a disk failure or a stolen laptop.
Point `BACKUP_DIR` at a folder that syncs to the cloud, for example in PowerShell:

```powershell
[Environment]::SetEnvironmentVariable('BACKUP_DIR', "$env:USERPROFILE\OneDrive\FeedbackHub-backups", 'User')
```

Then open a new terminal and run `docker-compose up -d` again.

## Make a backup now

Before an upgrade or a risky change:

```powershell
docker-compose exec backup sh /scripts/backup.sh once
```

## Check that backups work

```powershell
docker-compose logs backup
```

Each run prints `Backup written: feedbackhub_<date>.dump`. A failure prints
`Backup FAILED` and is retried the next day.

## Restore a backup

This replaces everything in the database with the contents of the backup.
Make a fresh backup first if the current data might still be needed.

```powershell
# 1. Stop the app so nothing writes during the restore.
docker-compose stop backend frontend backup

# 2. Restore (use the file name of the backup you want).
Get-Content -AsByteStream backups\feedbackhub_2026-12-12_134344.dump |
  docker-compose exec -T db pg_restore --clean --if-exists --no-owner -U feedbackhub -d feedbackhub

# 3. Start the app again.
docker-compose up -d
```

In Windows PowerShell 5.1, use `cmd /c "docker-compose exec -T db pg_restore --clean --if-exists --no-owner -U feedbackhub -d feedbackhub < backups\feedbackhub_2026-12-12_134344.dump"`
for step 2 instead, because `-AsByteStream` is only in PowerShell 7.

Users stay logged in after a restore only if the same `SECRET_KEY` is used.
