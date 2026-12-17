import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import getSql, { initDB } from "@/lib/db";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  verifySessionToken,
} from "@/lib/auth";
import {
  ADMIN_SESSION_BACKUP_COOKIE_NAME,
  canRestoreAdminSession,
} from "@/lib/auth-impersonation";

export async function POST() {
  try {
    const cookieStore = await cookies();
    const activeToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const backupToken = cookieStore.get(ADMIN_SESSION_BACKUP_COOKIE_NAME)?.value;
    const activeSession = activeToken ? await verifySessionToken(activeToken) : null;
    const backupSession = backupToken ? await verifySessionToken(backupToken) : null;

    if (
      !activeSession ||
      !backupSession ||
      !canRestoreAdminSession(
        activeSession.role,
        activeSession.impersonatorId,
        backupSession.userId,
        backupSession.role
      )
    ) {
      return NextResponse.json({ error: "Sesi impersonasi tidak valid" }, { status: 403 });
    }

    await initDB();
    const sql = getSql();
    const admins = await sql.query(
      "SELECT id, username, employee_id, name FROM users WHERE id = $1 AND role = 'admin'",
      [backupSession.userId]
    );
    if (admins.length === 0) {
      return NextResponse.json({ error: "Akun admin tidak ditemukan" }, { status: 403 });
    }

    const admin = admins[0];
    const token = await createSessionToken({
      userId: Number(admin.id),
      username: admin.employee_id || admin.username,
      name: admin.name,
      role: "admin",
    });
    const response = NextResponse.json({ success: true });
    response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    response.cookies.set(ADMIN_SESSION_BACKUP_COOKIE_NAME, "", {
      ...sessionCookieOptions(),
      maxAge: 0,
    });
    return response;
  } catch (error) {
    console.error("Stop user impersonation error:", error);
    return NextResponse.json({ error: "Gagal kembali ke akun admin" }, { status: 500 });
  }
}