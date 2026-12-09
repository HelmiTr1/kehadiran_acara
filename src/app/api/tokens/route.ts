import { NextResponse } from "next/server";
import getSql, { initDB } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await initDB();
  const sql = getSql();
  const { event_id } = await req.json();

  if (!event_id) {
    return NextResponse.json(
      { error: "event_id wajib diisi" },
      { status: 400 }
    );
  }

  let event;
  if (session.role === "admin") {
    event = await sql.query("SELECT id, parent_event_id, status FROM events WHERE id = $1", [event_id]);
  } else if (session.role === "asisten") {
    event = await sql.query(
      `SELECT id, parent_event_id, status FROM events WHERE id = $1 AND (
         user_id = $2 OR user_id IN (
           SELECT pic_user_id FROM pic_assistants WHERE assistant_user_id = $2
         )
       )`,
      [event_id, session.userId]
    );
  } else {
    event = await sql.query(
      "SELECT id, parent_event_id, status FROM events WHERE id = $1 AND user_id = $2",
      [event_id, session.userId]
    );
  }

  if (event.length === 0) {
    return NextResponse.json(
      { error: "Event tidak ditemukan" },
      { status: 404 }
    );
  }
  if (event[0].parent_event_id == null) {
    return NextResponse.json({ error: "Token hanya bisa dibuat untuk sub event" }, { status: 400 });
  }
  const parent = await sql.query("SELECT status FROM events WHERE id = $1", [event[0].parent_event_id]);
  if (event[0].status === "closed" || parent[0]?.status === "closed") {
    return NextResponse.json({ error: "Event utama sudah ditutup" }, { status: 409 });
  }

  const token = String(Math.floor(100000 + Math.random() * 900000));

  await sql.query(
    `INSERT INTO tokens (event_id, token, expires_at)
     VALUES ($1, $2, CURRENT_TIMESTAMP + INTERVAL '5 minutes')
     ON CONFLICT (event_id) DO UPDATE
       SET token = $2,
           expires_at = CURRENT_TIMESTAMP + INTERVAL '5 minutes',
           created_at = CURRENT_TIMESTAMP`,
    [event_id, token]
  );

  return NextResponse.json({ success: true, token });
}
