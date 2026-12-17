import { Pool } from "pg";

type Row = Record<string, any>;

export type Sql = {
  query(queryWithPlaceholders: string, params?: any[]): Promise<Row[]>;
};

let pool: Pool | null = null;
let sql: Sql | null = null;
let initPromise: Promise<void> | null = null;

function getSql(): Sql {
  if (sql) return sql;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL belum di-set. Tambahkan di .env.local (dev) atau Vercel Environment Variables."
    );
  }
  const isRemote = !/localhost|127\.0\.0\.1|::1/.test(url);
  pool = new Pool({
    connectionString: url,
    ssl: isRemote ? { rejectUnauthorized: false } : undefined,
    max: 10,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
  });
  const wrapped: Sql = {
    query: async (q, p) => {
      const res = await pool!.query(q, p);
      return res.rows;
    },
  };
  sql = wrapped;
  return wrapped;
}

export async function initDB() {
  if (initPromise) return initPromise;
  initPromise = _initDB();
  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

async function _initDB() {
  const sql = getSql();
  await sql.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      employee_id TEXT,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await sql.query(`
    DO $$ BEGIN
      ALTER TABLE users ADD COLUMN IF NOT EXISTS employee_id TEXT;
    EXCEPTION WHEN duplicate_column THEN NULL;
    END $$
  `);
  await sql.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_employee_id_unique ON users (employee_id) WHERE employee_id IS NOT NULL;
  `);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS events (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      parent_event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      event_date TEXT NOT NULL,
      location TEXT DEFAULT '',
      description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      closed_at TIMESTAMPTZ,
      closed_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await sql.query(`
    DO $$ BEGIN
      ALTER TABLE events ADD COLUMN IF NOT EXISTS parent_event_id INTEGER REFERENCES events(id) ON DELETE CASCADE;
      ALTER TABLE events ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'open';
      ALTER TABLE events ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
      ALTER TABLE events ADD COLUMN IF NOT EXISTS closed_by INTEGER REFERENCES users(id);
    EXCEPTION WHEN duplicate_column THEN NULL;
    END $$
  `);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS tokens (
      id SERIAL PRIMARY KEY,
      event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
      token TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE(event_id)
    )
  `);
  await sql.query(`
    DO $$ BEGIN
      ALTER TABLE tokens ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE tokens ADD COLUMN IF NOT EXISTS created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
    EXCEPTION WHEN duplicate_column THEN NULL;
    END $$
  `);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS attendance (
      id SERIAL PRIMARY KEY,
      event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL,
      employee_name TEXT NOT NULL,
      division TEXT NOT NULL,
      clock_in TEXT NOT NULL,
      clock_out TEXT,
      task TEXT,
      date TEXT NOT NULL,
      ip TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await sql.query(`
    DO $$ BEGIN
      ALTER TABLE attendance ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id);
    EXCEPTION WHEN duplicate_column THEN NULL;
    END $$
  `);
  await sql.query(`
    DO $$ BEGIN
      ALTER TABLE attendance ADD COLUMN IF NOT EXISTS date TEXT;
    EXCEPTION WHEN duplicate_column THEN NULL;
    END $$
  `);
  await sql.query(`
    DO $$ BEGIN
      ALTER TABLE attendance ADD COLUMN IF NOT EXISTS ip TEXT DEFAULT '';
    EXCEPTION WHEN duplicate_column THEN NULL;
    END $$
  `);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS divisions (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT
    )
  `);
  const seeded = await sql.query(
    "SELECT value FROM meta WHERE key = $1",
    ["divisions_seeded"]
  );
  if (seeded.length === 0) {
    const existingDivs = await sql.query(
      "SELECT COUNT(*)::int AS cnt FROM divisions"
    );
    if (existingDivs[0]?.cnt && existingDivs[0].cnt > 0) {
      await sql.query(
        "INSERT INTO meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING",
        ["divisions_seeded", "1"]
      );
    } else {
      await sql.query(`
          INSERT INTO divisions (name) VALUES
            ('Acara'),
            ('Logistik'),
            ('Dokumentasi'),
            ('Keamanan'),
            ('Kebersihan'),
            ('Konsumsi'),
            ('Humas'),
            ('Perlengkapan'),
            ('Sponsorship'),
            ('IT')
          ON CONFLICT (name) DO NOTHING
        `);
      await sql.query(
        "INSERT INTO meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING",
        ["divisions_seeded", "1"]
      );
    }
  }
  await sql.query(`
    DO $$ BEGIN
      ALTER TABLE events ADD COLUMN IF NOT EXISTS division_id INTEGER REFERENCES divisions(id);
    EXCEPTION WHEN duplicate_column THEN NULL;
    END $$
  `);
  await sql.query(`
    CREATE INDEX IF NOT EXISTS idx_events_parent_event_id ON events (parent_event_id)
  `);

  // Existing event rows contain the attendance data and therefore become
  // sub events. Create one main event per existing PIC and attach the old
  // rows to it once, preserving all tokens and attendance records.
  const legacyMigration = await sql.query(
    "SELECT value FROM meta WHERE key = $1",
    ["legacy_events_to_sub_events_v1"]
  );
  if (legacyMigration.length === 0) {
    const legacyEvents = await sql.query(
      `SELECT id, user_id, name, event_date, location, description, division_id
       FROM events WHERE parent_event_id IS NULL ORDER BY id ASC`
    );
    const groups = new Map<string, any[]>();
    for (const event of legacyEvents) {
      const key = event.user_id == null ? "null" : String(event.user_id);
      const group = groups.get(key) ?? [];
      group.push(event);
      groups.set(key, group);
    }
    for (const [ownerKey, group] of groups) {
      const first = group[0];
      const owner = ownerKey === "null" ? null : Number(ownerKey);
      const ownerName = owner
        ? await sql.query("SELECT name FROM users WHERE id = $1", [owner])
        : [];
      const label = ownerName[0]?.name ? ` — ${ownerName[0].name}` : "";
      const parent = await sql.query(
        `INSERT INTO events
           (user_id, name, event_date, location, description, division_id, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'open')
         RETURNING id`,
        [
          owner,
          `Event Utama${label}`,
          first.event_date,
          first.location || "",
          "Event utama hasil migrasi data lama.",
          first.division_id,
        ]
      );
      await sql.query(
        "UPDATE events SET parent_event_id = $1 WHERE id = ANY($2::int[])",
        [parent[0].id, group.map((event) => event.id)]
      );
    }
    await sql.query(
      "INSERT INTO meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING",
      ["legacy_events_to_sub_events_v1", "1"]
    );
  }
  await sql.query(`
    UPDATE attendance
    SET date = TO_CHAR(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')
    WHERE date IS NULL OR date = ''
  `);
  await sql.query(`
    UPDATE events
    SET division_id = (SELECT id FROM divisions WHERE name = 'Acara' LIMIT 1)
    WHERE division_id IS NULL
  `);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS user_events (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, event_id)
    )
  `);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS pic_assistants (
      id SERIAL PRIMARY KEY,
      pic_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      assistant_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(pic_user_id, assistant_user_id)
    )
  `);
  await sql.query(`
    CREATE INDEX IF NOT EXISTS idx_tokens_token ON tokens (token)
  `);
  await sql.query(`
    CREATE INDEX IF NOT EXISTS idx_attendance_user_event_date
    ON attendance (user_id, event_id, date)
  `);
}

export default getSql;
