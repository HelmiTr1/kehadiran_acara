import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import getSql from "@/lib/db";

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "kehadiran-acara-secret-change-in-production"
);

export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 hari
export const SESSION_COOKIE_NAME = "session";

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hashed: string) {
  return bcrypt.compare(password, hashed);
}

export type SessionPayload = {
  userId: number;
  username: string;
  name: string;
  role: "admin" | "pic" | "asisten" | "user";
  impersonatorId?: number;
  impersonationExpiresAt?: number;
};

export async function createSessionToken(payload: SessionPayload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(payload.impersonationExpiresAt ?? "30d")
    .sign(JWT_SECRET);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge: SESSION_MAX_AGE,
    path: "/",
  };
}

export async function verifySessionToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return payload as SessionPayload;
  } catch {
    return null;
  }
}

export async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  try {
    const sql = getSql();
    const user = await sql.query(
      "SELECT id, username, name, role FROM users WHERE id = $1",
      [payload.userId]
    );
    if (user.length === 0) return null;
    const impersonatorId = Number.isInteger(payload.impersonatorId)
      ? payload.impersonatorId
      : undefined;
    return {
      userId: user[0].id,
      username: user[0].username,
      name: user[0].name,
      role: impersonatorId ? "user" : user[0].role,
      impersonatorId,
      impersonationExpiresAt: payload.impersonationExpiresAt,
    };
  } catch {
    return payload;
  }
}
