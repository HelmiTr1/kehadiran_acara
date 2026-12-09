import { NextResponse } from "next/server";
import getSql, { initDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { canCloseEvent, canCreateMainEvent, getVisibleEventsQuery } from "@/lib/event-access";

const EVENT_FIELDS = `
  e.*, t.token, t.expires_at,
  u.name AS pic_name, u.employee_id AS pic_employee_id,
  d.name AS division_name, d.id AS division_id,
  p.name AS parent_name, p.status AS parent_status
`;

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await initDB();
  const sql = getSql();
  const visibility = getVisibleEventsQuery(session);
  const rows = await sql.query(
    `SELECT ${EVENT_FIELDS}
     FROM events e
     LEFT JOIN tokens t ON t.event_id = e.id
     LEFT JOIN users u ON u.id = e.user_id
     LEFT JOIN divisions d ON d.id = e.division_id
     LEFT JOIN events p ON p.id = e.parent_event_id
     ${visibility.sql}
     ORDER BY COALESCE(e.parent_event_id, e.id) DESC, e.parent_event_id NULLS FIRST, e.created_at DESC`,
    visibility.args
  );
  return NextResponse.json({
    success: true,
    data: rows.map((row) => ({ ...row, is_main: row.parent_event_id == null, is_accessible: row.status !== "closed" && row.parent_status !== "closed" })),
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "user") return NextResponse.json({ error: "Hanya PIC / Asisten / Admin yang bisa membuat event" }, { status: 403 });
  await initDB();
  const sql = getSql();
  const { name, event_date, location, description, division_id, parent_event_id, user_id } = await req.json();
  if (!name || !event_date) return NextResponse.json({ error: "Nama dan tanggal wajib diisi" }, { status: 400 });

  const parentId: number | null = parent_event_id ? Number(parent_event_id) : null;
  if (!parentId && !canCreateMainEvent(session.role)) {
    return NextResponse.json({ error: "Hanya admin yang bisa membuat event utama" }, { status: 403 });
  }
  let eventOwnerId = session.userId;
  if (!parentId) {
    const picId = Number(user_id);
    if (!Number.isInteger(picId) || picId <= 0) {
      return NextResponse.json({ error: "PIC event utama wajib dipilih" }, { status: 400 });
    }
    const pic = await sql.query("SELECT id FROM users WHERE id = $1 AND role = 'pic'", [picId]);
    if (pic.length === 0) return NextResponse.json({ error: "PIC yang dipilih tidak valid" }, { status: 400 });
    eventOwnerId = picId;
  }
  if (parentId) {
    const parent = await sql.query("SELECT id, user_id, parent_event_id, status FROM events WHERE id = $1", [parentId]);
    if (parent.length === 0 || parent[0].parent_event_id != null) return NextResponse.json({ error: "Event utama tidak ditemukan" }, { status: 404 });
    let owned = session.role === "admin" || Number(parent[0].user_id) === session.userId;
    if (!owned && session.role === "asisten") {
      owned = (await sql.query("SELECT 1 FROM pic_assistants WHERE assistant_user_id = $1 AND pic_user_id = $2", [session.userId, parent[0].user_id])).length > 0;
    }
    if (!owned) return NextResponse.json({ error: "Tidak ada akses ke event utama ini" }, { status: 403 });
    if (parent[0].status === "closed") return NextResponse.json({ error: "Event utama sudah ditutup admin" }, { status: 409 });
  }
  let effDivisionId = division_id || null;
  if (!effDivisionId) {
    const def = await sql.query("SELECT id FROM divisions ORDER BY id LIMIT 1");
    effDivisionId = def[0]?.id ?? null;
  }
  const result = await sql.query(
    `INSERT INTO events (user_id, parent_event_id, name, event_date, location, description, division_id, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'open') RETURNING id`,
    [eventOwnerId, parentId, name, event_date, location || "", description || "", effDivisionId]
  );
  return NextResponse.json({ success: true, id: result[0].id });
}

export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await initDB();
  const sql = getSql();
  const body = await req.json();
  const { id, action } = body;
  if (!id) return NextResponse.json({ error: "ID event wajib diisi" }, { status: 400 });
  const target = await sql.query(`SELECT e.*, p.status AS parent_status FROM events e LEFT JOIN events p ON p.id = e.parent_event_id WHERE e.id = $1`, [id]);
  if (target.length === 0) return NextResponse.json({ error: "Event tidak ditemukan" }, { status: 404 });
  const event = target[0];

  if (action === "close") {
    if (!canCloseEvent(session.role, event.parent_event_id == null)) return NextResponse.json({ error: "Hanya admin yang bisa menutup event utama" }, { status: 403 });
    if (event.status === "closed") return NextResponse.json({ error: "Event utama sudah ditutup" }, { status: 409 });
    await sql.query("UPDATE events SET status = 'closed', closed_at = CURRENT_TIMESTAMP, closed_by = $1 WHERE id = $2", [session.userId, id]);
    return NextResponse.json({ success: true, message: "Event utama berhasil ditutup" });
  }

  const isAdmin = session.role === "admin";
  const isOwner = Number(event.user_id) === session.userId;
  if (!isAdmin && !isOwner) return NextResponse.json({ error: "Tidak ada akses untuk mengubah event ini" }, { status: 403 });
  if (event.status === "closed" || event.parent_status === "closed") return NextResponse.json({ error: "Event sudah ditutup dan tidak dapat diubah" }, { status: 409 });
  if (body.user_id !== undefined) {
    if (!isAdmin) return NextResponse.json({ error: "Hanya admin yang bisa mengganti PIC event" }, { status: 403 });
    const newPic = await sql.query("SELECT id FROM users WHERE id = $1 AND role = 'pic'", [body.user_id]);
    if (newPic.length === 0) return NextResponse.json({ error: "PIC yang dipilih tidak valid" }, { status: 400 });
  }
  const name = body.name ?? event.name;
  if (!name) return NextResponse.json({ error: "Nama event wajib diisi" }, { status: 400 });
  await sql.query(
    `UPDATE events SET name = $1, event_date = $2, location = $3, description = $4, division_id = $5, user_id = COALESCE($6, user_id) WHERE id = $7`,
    [name, body.event_date ?? event.event_date, body.location ?? event.location, body.description ?? event.description, body.division_id ?? event.division_id, body.user_id !== undefined ? Number(body.user_id) : null, id]
  );
  return NextResponse.json({ success: true, message: "Event berhasil diperbarui" });
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await initDB();
  const sql = getSql();
  const { id } = await req.json();
  if (!id) return NextResponse.json({ error: "ID event wajib diisi" }, { status: 400 });
  const target = await sql.query("SELECT user_id FROM events WHERE id = $1", [id]);
  if (target.length === 0) return NextResponse.json({ error: "Event tidak ditemukan" }, { status: 404 });
  if (session.role !== "admin" && Number(target[0].user_id) !== session.userId) return NextResponse.json({ error: "Tidak ada akses untuk menghapus event ini" }, { status: 403 });
  await sql.query("DELETE FROM events WHERE id = $1", [id]);
  return NextResponse.json({ success: true, message: "Event berhasil dihapus" });
}
