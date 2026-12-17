import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import getSql, { initDB } from "@/lib/db";
import {
  createSessionToken,
  getSession,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  verifySessionToken,
} from "@/lib/auth";
import {
  ADMIN_SESSION_BACKUP_COOKIE_NAME,
  ADMIN_SESSION_BACKUP_MAX_AGE,
  canImpersonateRole,
  canStartImpersonation,
} from "@/lib/auth-impersonation";

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session || !canStartImpersonation(session.role)) {
      return NextResponse.json({ error: "Hanya admin yang bisa masuk sebagai user" }, { status: 403 });
    }

    const body = await req.json();
    const targetId = Number(body.user_id);
    if (!Number.isSafeInteger(targetId) || targetId <= 0) {
      return NextResponse.json({ error: "User tidak valid" }, { status: 400 });
    }

    const cookieStore = await cookies();
    const originalToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const originalSession = originalToken ? await verifySessionToken(originalToken) : null;
    if (
      !originalToken ||
      !originalSession ||
      originalSession.userId !== session.userId ||
      originalSession.role !== "admin" ||
      originalSession.impersonatorId
    ) {
      return NextResponse.json({ error: "Sesi admin tidak valid" }, { status: 401 });
    }

    await initDB();
    const sql = getSql();
    const admins = await sql.query(
      "SELECT id, role FROM users WHERE id = $1",
      [session.userId]
    );
    if (admins[0]?.role !== "admin") {
      return NextResponse.json({ error: "Hanya admin yang bisa masuk sebagai user" }, { status: 403 });
    }

    const targets = await sql.query(
      "SELECT id, username, employee_id, name, role FROM users WHERE id = $1",
      [targetId]
    );
    if (targets.length === 0 || !canImpersonateRole(targets[0].role)) {
      return NextResponse.json({ error: "Hanya akun user biasa yang bisa diuji" }, { status: 404 });
    }

    const target = targets[0];
    const impersonationExpiresAt =
      Math.floor(Date.now() / 1000) + ADMIN_SESSION_BACKUP_MAX_AGE;
    const token = await createSessionToken({
      userId: Number(target.id),
      username: target.employee_id || target.username,
      name: target.name,
      role: "user",
      impersonatorId: Number(session.userId),
      impersonationExpiresAt,
    });
    const response = NextResponse.json({
      success: true,
      user: { id: target.id, name: target.name },
    });
    response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    response.cookies.set(ADMIN_SESSION_BACKUP_COOKIE_NAME, originalToken, {
      ...sessionCookieOptions(),
      maxAge: ADMIN_SESSION_BACKUP_MAX_AGE,
    });
    return response;
  } catch (error) {
    console.error("Start user impersonation error:", error);
    return NextResponse.json({ error: "Gagal masuk sebagai user" }, { status: 500 });
  }
}