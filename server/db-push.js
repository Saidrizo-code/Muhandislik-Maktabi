// Lokal data/db.json dagi ma'lumotni Postgres bazaga ko'chiradi.
// Ishlatish: DATABASE_URL=postgres://... npm run db:push
// Bazada ma'lumot bo'lsa, ustidan yozish uchun: npm run db:push -- --force
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const DATABASE_URL = process.env.DATABASE_URL || '';
const force = process.argv.includes('--force');

if (!DATABASE_URL) {
  console.error("DATABASE_URL yo'q. Avval .env ga Neon ulanish havolasini yozing.");
  process.exit(1);
}
if (!fs.existsSync(DB_PATH)) {
  console.error(`Lokal baza topilmadi: ${DB_PATH}`);
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  ssl: /localhost|127\.0\.0\.1/.test(DATABASE_URL) ? false : { rejectUnauthorized: false },
});

try {
  await pool.query('CREATE TABLE IF NOT EXISTS app_state (id int primary key, data jsonb not null, updated_at timestamptz not null default now())');
  const { rows } = await pool.query('SELECT data FROM app_state WHERE id = 1');
  if (rows[0] && !force) {
    const d = rows[0].data || {};
    console.error(
      `Postgres bazada allaqachon ma'lumot bor (o'quvchilar: ${(d.students || []).length}, ustozlar: ${(d.teachers || []).length}).\n` +
        "Ustidan yozish uchun: npm run db:push -- --force"
    );
    process.exit(1);
  }
  await pool.query(
    `INSERT INTO app_state (id, data, updated_at) VALUES (1, $1::jsonb, now())
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [JSON.stringify(data)]
  );
  const faces = (data.students || []).filter((s) => s.faceDescriptors?.length).length;
  console.log(
    `Bazaga ko'chirildi: o'quvchilar ${(data.students || []).length}, ustozlar ${(data.teachers || []).length}, Face ID (o'quvchi) ${faces}.`
  );
} finally {
  await pool.end();
}
