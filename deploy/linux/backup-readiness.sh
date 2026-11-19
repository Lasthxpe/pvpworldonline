#!/usr/bin/env bash
# Read-only storage/off-machine gate. Starts no containers and writes no database.
source "$(dirname "$0")/common.sh"
source "$CONTROL/backup-storage.sh"
backup_storage_check
backup_space_check
backup_offsite_check
echo "Backup readiness passed (${BACKUP_STORAGE_MODE:-hdd})."
