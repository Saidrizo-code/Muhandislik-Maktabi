import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Render kabi serverlarda ma'lumotlarni doimiy diskka saqlash uchun DATA_DIR beriladi
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

export const GROUPS = ['7.01', '7.02', '8.01', '8.02', '9.01', '9.02', '10.01', '10.02', '11.01', '11.02'];
export const SUBJECTS = ['Matematika', 'Fizika', 'Informatika', 'Ingliz tili', 'Ona tili', 'Kimyo'];
// Faqat shu fanlarda sinf 2 kichik guruhga bo'linadi. Boshqa fanlarda butun sinf beriladi.
export const SPLIT_SUBJECTS = ['Matematika', 'Fizika'];

let data = null;

function seed() {
  const students = [
    { firstName: 'Diyorbek', lastName: 'Rahimov', group: '7.01', missedDays: 2, grades: { 1: 5, 2: 4 } },
    { firstName: 'Malika', lastName: 'Yusupova', group: '7.01', missedDays: 0, grades: { 1: 5, 2: 5 } },
    { firstName: 'Sardor', lastName: 'Toshmatov', group: '8.01', missedDays: 4, grades: { 1: 4, 2: 3 } },
    { firstName: 'Nilufar', lastName: 'Ergasheva', group: '11.01', missedDays: 1, grades: { 1: 5, 2: 5 } },
  ].map((s, i) => ({
    id: 's' + (i + 1),
    ...s,
    login: s.group + '-' + String(i + 1).padStart(2, '0'),
    password: '12345',
    coins: [40, 70, 25, 55][i],
    faceDescriptors: [],
    createdAt: new Date().toISOString(),
  }));

  return {
    settings: {
      adminLogin: 'admin',
      adminPassword: 'admin123',
      quarterEnd: '2026-12-25',
      coinsForHomework: 10,
      telegramToken: '',
      telegramGroups: {},
      loginVideo: '',
    },
    attendance: [],
    attendanceReports: {},
    bsbResults: [],
    chsbResults: [],
    chsbTests: [],
    chsbAttempts: [],
    classTeachers: {},
    quizQuestions: [],
    contestAttempts: [],
    students,
    teachers: [
      { id: 't1', firstName: 'Aziz', lastName: 'Karimov', login: 'ustoz', password: '12345', subject: 'Matematika', groups: ['7.01'], subgroup: 1, group: '7.01', coins: 0, faceDescriptors: [], createdAt: new Date().toISOString() },
      { id: 't2', firstName: 'Gulnora', lastName: 'Saidova', login: 'ustoz8', password: '12345', subject: 'Ingliz tili', groups: ['8.01'], subgroup: null, group: '8.01', coins: 0, faceDescriptors: [], createdAt: new Date().toISOString() },
    ],
    homeworks: [],
    submissions: [],
    mocks: [
      { id: 'm1', title: 'Matematikadan 1-mock', subject: 'Matematika', date: '2026-12-20', group: '7.01', description: 'Algebra va geometriya mavzulari. 40 ta savol.' },
      { id: 'm2', title: 'Ingliz tili mock', subject: 'Ingliz tili', date: '2026-12-22', group: 'all', description: 'Reading va Listening qismlari.' },
    ],
    prep: {
      bsb: [
        { id: 'p1', title: 'BSB namunaviy savollari', subject: 'Matematika', content: '1) Tenglamani yeching: 2x + 5 = 15\n2) Uchburchak perimetrini toping...' },
      ],
      chsb: [
        { id: 'p2', title: 'CHSB yozma ish mavzulari', subject: 'Ona tili', content: '1) Erkin mavzu: Vatan...\n2) Matn ustida ishlash.' },
      ],
    },
    coinsLog: [],
  };
}

function load() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  if (fs.existsSync(DB_PATH)) {
    data = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    // Eski bazani yangi maydonlar bilan to'ldirish
    data.attendance ??= [];
    data.attendanceReports ??= {};
    data.bsbResults ??= [];
    data.chsbResults ??= [];
    data.chsbTests ??= [];
    data.chsbAttempts ??= [];
    data.settings.telegramToken ??= '';
    data.settings.telegramGroups ??= {};
    data.settings.loginVideo ??= '';
    data.classTeachers ??= {};
    data.quizQuestions ??= [];
    data.contestAttempts ??= [];
    // O'quvchi kichik guruhi: 1 yoki 2 (Matematika va Fizika uchun)
    for (const s of data.students || []) {
      if (s.subgroup !== 1 && s.subgroup !== 2) s.subgroup = 1;
    }
    // Ustoz: fan, bir nechta sinf va kichik guruh
    for (const t of data.teachers || []) {
      if (!Array.isArray(t.groups) || t.groups.length === 0) {
        t.groups = t.group ? [t.group] : [];
      }
      t.group = t.groups[0] || '';
      t.subject ??= '';
      if (SPLIT_SUBJECTS.includes(t.subject)) {
        if (t.subgroup !== 1 && t.subgroup !== 2) t.subgroup = 1;
      } else {
        t.subgroup = null;
      }
    }
  } else {
    data = seed();
    save();
  }
  return data;
}

export function save() {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
}

export function getDB() {
  if (!data) load();
  return data;
}

export function uid(prefix = 'id') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function publicUser(u, role) {
  if (!u) return null;
  const { password, faceDescriptors, ...rest } = u;
  return { ...rest, role, hasFace: Array.isArray(faceDescriptors) && faceDescriptors.length > 0 };
}

export function businessDaysLeft(quarterEnd) {
  const end = new Date(quarterEnd + 'T23:59:59');
  const now = new Date();
  if (isNaN(end.getTime()) || end < now) return 0;
  let count = 0;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (d <= last) {
    const day = d.getDay();
    if (day !== 0 && day !== 6) count++;
    d.setDate(d.getDate() + 1);
  }
  return count;
}
