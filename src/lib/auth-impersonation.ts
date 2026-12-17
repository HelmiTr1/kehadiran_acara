export const ADMIN_SESSION_BACKUP_COOKIE_NAME = "admin-session-backup";
export const ADMIN_SESSION_BACKUP_MAX_AGE = 4 * 60 * 60;

export function canStartImpersonation(role: string) {
  return role === "admin";
}

export function canImpersonateRole(role: string) {
  return role === "user";
}

export function canRestoreAdminSession(
  activeRole: string,
  activeImpersonatorId: number | undefined,
  backupAdminId: number,
  backupAdminRole: string
) {
  return (
    activeRole === "user" &&
    Number.isInteger(activeImpersonatorId) &&
    activeImpersonatorId === backupAdminId &&
    backupAdminRole === "admin"
  );
}