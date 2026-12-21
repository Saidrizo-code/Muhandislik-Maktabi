import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { uid, save } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
// Ro'yxat fayllari loyiha ildizida turadi va GitHub ga yuboriladi.
const ROYXAT_PATH = process.env.ROYXAT_FILE || path.join(ROOT, 'royxat.txt');
const TELEGRAM_PATH = process.env.TELEGRAM_FILE || path.join(ROOT, 'telegram.txt');

function readLines(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\r?\n/);
}

// "8.01- ..." ko'rinishidagi qator: guruh va undan keyingi qiymat
const GROUP_RE = /^(\d{1,2}\.\d{2})\s*[-–—:=]\s*(.*)$/;

// "ism= Ali familiya= Valiyev login= ... parol= ..." qatorini o'qish
export function parseStudentLine(line) {
  const keys = { ism: 'firstName', familiya: 'lastName', login: 'login', parol: 'password' };
  const re = /(ism|familiya|login|parol)\s*=\s*/gi;
  const ms = [...line.matchAll(re)];
  const out = {};
  ms.forEach((m, i) => {
    const start = m.index + m[0].length;
    const end = i + 1 < ms.length ? ms[i + 1].index : line.length;
    const val = line.slice(start, end).trim().replace(/\s+/g, ' ');
    if (val) out[keys[m[1].toLowerCase()]] = val;
  });
  return out;
}

function importStudents(db) {
  let group = '';
  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const raw of readLines(ROYXAT_PATH)) {
    let line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const g = line.match(GROUP_RE);
    if (g) {
      group = g[1];
      line = g[2].trim();
      if (!line) continue;
    }
    const p = parseStudentLine(line);
    // Bo'sh shablon qatori: hech qanday qiymat yo'q
    if (!p.firstName && !p.lastName && !p.login && !p.password) continue;
    if (!group || !p.firstName || !p.lastName || !p.login || !p.password) {
      skipped++;
      console.warn(`Royxat: to'liq emas, o'tkazib yuborildi: ${raw.trim()}`);
      continue;
    }
    const existing = db.students.find((s) => s.login === p.login);
    if (existing) {
      if (existing.group !== group) {
        skipped++;
        console.warn(`Royxat: ${p.login} logini boshqa guruhda (${existing.group}) bor, o'tkazib yuborildi`);
        continue;
      }
      if (
        existing.firstName !== p.firstName ||
        existing.lastName !== p.lastName ||
        existing.password !== p.password
      ) {
        existing.firstName = p.firstName;
        existing.lastName = p.lastName;
        existing.password = p.password;
        updated++;
      }
      continue;
    }
    if (p.login === db.settings.adminLogin || db.teachers.some((t) => t.login === p.login)) {
      skipped++;
      console.warn(`Royxat: ${p.login} logini band, o'tkazib yuborildi`);
      continue;
    }
    db.students.push({
      id: uid('s'),
      firstName: p.firstName,
      lastName: p.lastName,
      login: p.login,
      password: p.password,
      group,
      subgroup: 1,
      missedDays: 0,
      grades: {},
      coins: 0,
      faceDescriptors: [],
      createdAt: new Date().toISOString(),
    });
    added++;
  }
  if (added || updated) {
    console.log(`Royxat: ${added} ta yangi o'quvchi qo'shildi, ${updated} ta yangilandi`);
  }
  if (skipped) console.warn(`Royxat: ${skipped} ta qator o'tkazib yuborildi`);
  return added + updated > 0;
}

function importTelegram(db) {
  let changed = 0;
  db.settings.telegramGroups ??= {};
  for (const raw of readLines(TELEGRAM_PATH)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(GROUP_RE);
    if (!m) continue;
    const id = m[2].trim();
    if (!id) continue;
    if (db.settings.telegramGroups[m[1]] !== id) {
      db.settings.telegramGroups[m[1]] = id;
      changed++;
    }
  }
  if (changed) console.log(`Telegram: ${changed} ta guruh ID si yangilandi`);
  return changed > 0;
}

// Server ishga tushganda royxat.txt va telegram.txt dagi ma'lumotni bazaga qo'shadi.
export function applyRoyxat(db) {
  db.settings ??= {};
  const a = importStudents(db);
  const b = importTelegram(db);
  if (a || b) save();
}
