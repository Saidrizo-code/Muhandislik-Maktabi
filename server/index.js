import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDB, getDB, save, uid, publicUser, GROUPS, SUBJECTS, SPLIT_SUBJECTS, businessDaysLeft } from './db.js';
import { checkHomeworkWithAI } from './ai.js';
import { CHSB_COMBINED_SUBJECTS, extractFileText, parseQuestionsFromText, normalizeQuestion, sameAnswer } from './chsb.js';
import { sendTelegramPhoto, sendTelegramMessage } from './telegram.js';
import { applyRoyxat } from './royxat.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(ROOT, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOAD_DIR));

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).slice(0, 12);
      cb(null, uid('f') + ext);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;

function findStudent(db, id) {
  return db.students.find((s) => s.id === id);
}
function findTeacher(db, id) {
  return db.teachers.find((t) => t.id === id);
}
// Lavozim faqat ikkita: admin (direktor, direktor o'rinbosari, maslahatchi) va dasturchi
const ADMIN_ROLES = ['admin', 'developer'];
function adminRoleOf(a) {
  return a?.role === 'developer' ? 'developer' : 'admin';
}
function adminPublic(a) {
  const { password, ...rest } = a || {};
  return { ...rest, role: 'admin', adminRole: adminRoleOf(a), id: a?.id || 'admin' };
}
function teacherGroups(t) {
  if (Array.isArray(t.groups) && t.groups.length) return t.groups;
  return t.group ? [t.group] : [];
}
function teacherIsSplit(t) {
  return SPLIT_SUBJECTS.includes(t.subject);
}
// Ustozning o'quvchilari: o'z sinflari. Matematika/Fizika/Ingliz tilida faqat o'z kichik guruhi.
function teacherStudents(db, t) {
  const gs = teacherGroups(t);
  const split = teacherIsSplit(t);
  const sub = Number(t.subgroup) === 2 ? 2 : 1;
  return db.students.filter((s) => gs.includes(s.group) && (!split || Number(s.subgroup || 1) === sub));
}
// O'quvchi uy ishini ko'radimi: sinfi mos, kichik guruhli ish bo'lsa guruhi ham mos
function studentSeesHomework(s, hw) {
  if (hw.group !== s.group) return false;
  if (hw.subgroup && Number(hw.subgroup) !== Number(s.subgroup || 1)) return false;
  return true;
}
function ranking(db) {
  return [...db.students]
    .sort((a, b) => (b.coins || 0) - (a.coins || 0))
    .map((s, i) => ({
      place: i + 1,
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
      group: s.group,
      coins: s.coins || 0,
    }));
}
function addCoins(db, student, amount, reason) {
  student.coins = (student.coins || 0) + amount;
  db.coinsLog.push({ id: uid('c'), studentId: student.id, amount, reason, at: new Date().toISOString() });
}

function isPastDeadline(hw) {
  if (!hw.deadline) return false;
  return new Date(hw.deadline + 'T23:59:59') < new Date();
}

function homeworkState(s, sub, hw) {
  if (sub) return sub.status; // ai_checked | accepted | not_done
  if (hw.uploadRequired === false) return 'manual'; // o'quvchi yuklamaydi, ustoz o'zi baholaydi
  if (isPastDeadline(hw)) return 'not_done';
  return 'pending';
}

/* ---------------- Auth ---------------- */
app.post('/api/login', (req, res) => {
  const db = getDB();
  const { login, password, role } = req.body || {};
  const l = String(login || '').trim();
  const p = String(password || '');
  if (role === 'admin' || !role) {
    const a = (db.admins || []).find((x) => x.login === l && x.password === p);
    if (a) {
      const u = adminPublic(a);
      if (u.adminRole === 'developer') return res.json({ role: 'developer', user: { ...u, role: 'developer' } });
      return res.json({ role: 'admin', user: u });
    }
    // Eski admin logini: dasturchi sifatida kiradi
    if (l === db.settings.adminLogin && p === db.settings.adminPassword) {
      return res.json({ role: 'developer', user: { id: 'admin', firstName: 'Dasturchi', lastName: '', login: l, role: 'developer', adminRole: 'developer' } });
    }
  }
  if (role === 'student' || !role) {
    const s = db.students.find((x) => x.login === l && x.password === p);
    if (s) return res.json({ role: 'student', user: publicUser(s, 'student') });
  }
  if (role === 'teacher' || !role) {
    const t = db.teachers.find((x) => x.login === l && x.password === p);
    if (t) return res.json({ role: 'teacher', user: publicUser(t, 'teacher') });
  }
  res.status(401).json({ error: "Login yoki parol xato" });
});

function dist(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

app.post('/api/face-login', (req, res) => {
  const db = getDB();
  const descriptor = req.body?.descriptor;
  if (!Array.isArray(descriptor) || descriptor.length !== 128) {
    return res.status(400).json({ error: "Yuz ma'lumoti noto'g'ri" });
  }
  let best = null;
  const check = (list, role) => {
    for (const u of list) {
      for (const d of u.faceDescriptors || []) {
        const dd = dist(descriptor, d);
        if (dd < 0.5 && (!best || dd < best.dd)) best = { u, role, dd };
      }
    }
  };
  check(db.students, 'student');
  check(db.teachers, 'teacher');
  if (!best) return res.status(401).json({ error: "Yuz tanilmadi. Avval Face ID ni ro'yxatga oling yoki login/parol bilan kiring." });
  res.json({ role: best.role, user: publicUser(best.u, best.role) });
});

app.post('/api/face-enroll', (req, res) => {
  const db = getDB();
  const { role, id, descriptor } = req.body || {};
  if (!Array.isArray(descriptor) || descriptor.length !== 128) {
    return res.status(400).json({ error: "Yuz ma'lumoti noto'g'ri" });
  }
  const u = role === 'teacher' ? findTeacher(db, id) : findStudent(db, id);
  if (!u) return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });
  u.faceDescriptors = [...(u.faceDescriptors || []).slice(-2), descriptor];
  save();
  res.json({ ok: true, user: publicUser(u, role) });
});

app.get('/api/meta', (_req, res) => res.json({ groups: GROUPS, subjects: SUBJECTS, splitSubjects: SPLIT_SUBJECTS }));

/* ---------------- Level 1: home ---------------- */
app.get('/api/students/:id/overview', (req, res) => {
  const db = getDB();
  const s = findStudent(db, req.params.id);
  if (!s) return res.status(404).json({ error: 'O\'quvchi topilmadi' });
  const rank = ranking(db).find((r) => r.id === s.id);
  const ctId = db.classTeachers?.[s.group];
  const ct = ctId ? findTeacher(db, ctId) : null;
  const hws = db.homeworks.filter((h) => studentSeesHomework(s, h));
  const subs = db.submissions.filter((x) => x.studentId === s.id);
  const pending = hws.filter((h) => {
    const sub = subs.filter((x) => x.homeworkId === h.id).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
    return homeworkState(s, sub, h) === 'pending';
  }).length;
  res.json({
    student: publicUser(s, 'student'),
    missedDays: s.missedDays || 0,
    remainingDays: businessDaysLeft(db.settings.quarterEnd),
    quarterEnd: db.settings.quarterEnd,
    grades: s.grades || {},
    coins: s.coins || 0,
    place: rank?.place || 0,
    pendingHomework: pending,
    classTeacher: ct ? `${ct.firstName} ${ct.lastName}` : '',
  });
});

/* ---------------- Mocks ---------------- */
app.get('/api/mocks', (req, res) => {
  const db = getDB();
  res.json(db.mocks);
});
app.post('/api/mocks', (req, res) => {
  const db = getDB();
  const { title, subject, date, group, description } = req.body || {};
  if (!title) return res.status(400).json({ error: 'Nom kiriting' });
  const m = { id: uid('m'), title, subject: subject || '', date: date || '', group: group || 'all', description: description || '' };
  db.mocks.push(m);
  save();
  res.json(m);
});
app.put('/api/mocks/:id', (req, res) => {
  const db = getDB();
  const m = db.mocks.find((x) => x.id === req.params.id);
  if (!m) return res.status(404).json({ error: 'Mock topilmadi' });
  Object.assign(m, req.body);
  save();
  res.json(m);
});
app.delete('/api/mocks/:id', (req, res) => {
  const db = getDB();
  db.mocks = db.mocks.filter((x) => x.id !== req.params.id);
  save();
  res.json({ ok: true });
});

/* ---------------- BSB / CHSB preparation ---------------- */
app.get('/api/prep', (_req, res) => res.json(getDB().prep));
app.get('/api/chsb-subjects', (_req, res) => res.json({ combined: CHSB_COMBINED_SUBJECTS, all: SUBJECTS }));
app.post('/api/prep', (req, res) => {
  const db = getDB();
  const { type, title, subject, content } = req.body || {};
  if (!['bsb', 'chsb'].includes(type) || !title) return res.status(400).json({ error: "Bo'lim yoki nom noto'g'ri" });
  const item = { id: uid('p'), title, subject: subject || '', content: content || '' };
  db.prep[type].push(item);
  save();
  res.json(item);
});
app.delete('/api/prep/:type/:id', (req, res) => {
  const db = getDB();
  const { type, id } = req.params;
  if (!db.prep[type]) return res.status(404).json({ error: "Bo'lim topilmadi" });
  db.prep[type] = db.prep[type].filter((x) => x.id !== id);
  save();
  res.json({ ok: true });
});

/* ---------------- Activity (faollar jadvali) ---------------- */
app.get('/api/activity', (_req, res) => {
  const db = getDB();
  res.json({ ranking: ranking(db), top: 3 });
});
app.post('/api/coins', (req, res) => {
  const db = getDB();
  const { studentId, amount, reason } = req.body || {};
  const s = findStudent(db, studentId);
  if (!s) return res.status(404).json({ error: "O'quvchi topilmadi" });
  const n = Math.round(Number(amount) || 0);
  if (!n) return res.status(400).json({ error: "Tanga miqdori noto'g'ri" });
  addCoins(db, s, n, reason || 'Ustoz tomonidan');
  save();
  res.json(publicUser(s, 'student'));
});

/* ---------------- Homework: student ---------------- */
app.get('/api/students/:id/homework', (req, res) => {
  const db = getDB();
  const s = findStudent(db, req.params.id);
  if (!s) return res.status(404).json({ error: "O'quvchi topilmadi" });
  const list = db.homeworks
    .filter((h) => studentSeesHomework(s, h))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((h) => {
      const subs = db.submissions
        .filter((x) => x.homeworkId === h.id && x.studentId === s.id)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      const sub = subs[0] || null;
      const teacher = findTeacher(db, h.teacherId);
      return {
        ...h,
        teacherName: teacher ? `${teacher.firstName} ${teacher.lastName}` : '',
        submission: sub,
        state: homeworkState(s, sub, h),
        pastDeadline: isPastDeadline(h),
      };
    });
  res.json(list);
});

app.post('/api/homework/:id/submit', upload.fields([{ name: 'file', maxCount: 1 }, { name: 'photo', maxCount: 1 }]), async (req, res) => {
  const db = getDB();
  const hw = db.homeworks.find((h) => h.id === req.params.id);
  const s = findStudent(db, req.body.studentId);
  if (!hw || !s) return res.status(404).json({ error: 'Uy ishi yoki o\'quvchi topilmadi' });
  if (!studentSeesHomework(s, hw)) return res.status(403).json({ error: "Bu uy ishi sizning guruhingizga tegishli emas" });
  if (hw.uploadRequired === false) return res.status(400).json({ error: "Bu uy ishini yuklash shart emas. O'qituvchi o'zi baholaydi." });

  const file = req.files?.photo?.[0] || req.files?.file?.[0] || null;
  let text = String(req.body.text || '').trim();
  let fileName = file ? Buffer.from(file.originalname, 'latin1').toString('utf8') : '';
  let fileUrl = file ? '/uploads/' + file.filename : '';

  // Matnli fayl bo'lsa, mazmunini o'qib AI ga beramiz
  if (!text && file) {
    const ext = path.extname(file.filename).toLowerCase();
    if (['.txt', '.md', '.csv'].includes(ext)) {
      text = fs.readFileSync(file.path, 'utf8').slice(0, 8000).trim();
    }
  }
  if (!text && !file) return res.status(400).json({ error: 'Javob matnini yozing, rasmga tushing yoki fayl yuklang' });

  const aiResult = await checkHomeworkWithAI({
    subject: hw.subject,
    title: hw.title,
    description: hw.description,
    answer: text || `(Fayl yuklandi: ${fileName})`,
  });

  const submission = {
    id: uid('sub'),
    homeworkId: hw.id,
    studentId: s.id,
    group: s.group,
    text,
    fileName,
    fileUrl,
    aiResult,
    status: 'ai_checked',
    submittedAt: new Date().toISOString(),
    teacherComment: '',
  };
  db.submissions.push(submission);

  let awarded = 0;
  save();
  res.json({ submission, awarded });
});

/* ---------------- Homework: teacher ---------------- */
app.get('/api/teachers/:id/dashboard', (req, res) => {
  const db = getDB();
  const t = findTeacher(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Ustoz topilmadi' });
  const now = Date.now();
  const tGroups = teacherGroups(t);
  const tSplit = teacherIsSplit(t);
  const tSub = tSplit ? (Number(t.subgroup) === 2 ? 2 : 1) : null;
  // Ustoz faqat o'zi qo'ygan uy ishlarini ko'radi
  const hws = db.homeworks
    .filter((h) => h.teacherId === t.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const hwIds = new Set(hws.map((h) => h.id));
  const subs = db.submissions.filter((x) => hwIds.has(x.homeworkId));
  const students = teacherStudents(db, t);

  const enrich = (sub) => {
    const hw = hws.find((h) => h.id === sub.homeworkId);
    const st = findStudent(db, sub.studentId);
    return {
      ...sub,
      homeworkTitle: hw?.title || '',
      homeworkSubject: hw?.subject || '',
      studentName: st ? `${st.firstName} ${st.lastName}` : "O'quvchi",
    };
  };

  const unchecked = subs
    .filter((x) => x.status === 'ai_checked' && now - new Date(x.submittedAt).getTime() < WEEK)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    .map(enrich);

  const notDoneSubs = subs
    .filter((x) => x.status === 'not_done' || (x.status === 'ai_checked' && now - new Date(x.submittedAt).getTime() >= WEEK))
    .map((x) => ({ ...enrich(x), reason: x.status === 'not_done' ? "Ustoz bajarilmadi deb belgiladi" : "1 hafta ichida tekshirilmadi" }));

  // Muddati o'tgan, o'quvchi yuklamagan uy ishlari
  const missing = [];
  for (const hw of hws) {
    if (!isPastDeadline(hw) || hw.uploadRequired === false) continue;
    for (const st of students) {
      const has = subs.some((x) => x.homeworkId === hw.id && x.studentId === st.id && x.status !== 'not_done');
      if (!has) {
        missing.push({
          id: 'miss-' + hw.id + '-' + st.id,
          homeworkId: hw.id,
          homeworkTitle: hw.title,
          homeworkSubject: hw.subject,
          studentId: st.id,
          studentName: `${st.firstName} ${st.lastName}`,
          deadline: hw.deadline,
          reason: "Uy ishi yuklanmagan",
        });
      }
    }
  }

  res.json({
    teacher: publicUser(t, 'teacher'),
    group: tGroups[0] || '',
    groups: tGroups,
    allGroups: GROUPS,
    subject: t.subject || '',
    subgroup: tSub,
    split: tSplit,
    groupLabel: tGroups.join(', ') + (tSplit ? ` • ${tSub}-guruh` : ''),
    classTeacherGroups: GROUPS.filter((g) => db.classTeachers?.[g] === t.id),
    homeworks: hws.map((h) => ({
      ...h,
      submissionsCount: subs.filter((x) => x.homeworkId === h.id).length,
      studentsCount: students.filter((s) => s.group === h.group && (!h.subgroup || Number(s.subgroup || 1) === Number(h.subgroup))).length,
    })),
    unchecked,
    // O'quvchi yuklamaydigan uy ishlari: ustoz o'zi ball beradi
    manualHomeworks: hws
      .filter((h) => h.uploadRequired === false)
      .map((h) => ({
        ...h,
        grades: students
          .filter((st) => st.group === h.group && (!h.subgroup || Number(st.subgroup || 1) === Number(h.subgroup)))
          .map((st) => {
            const sub = db.submissions
              .filter((x) => x.homeworkId === h.id && x.studentId === st.id)
              .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
            return {
              studentId: st.id,
              name: `${st.firstName} ${st.lastName}`,
              coins: sub && sub.coins != null ? sub.coins : null,
              comment: sub?.teacherComment || '',
              checkedAt: sub?.teacherCheckedAt || '',
            };
          }),
      })),
    notDone: [...notDoneSubs.map((n) => ({ ...n, deadline: hws.find((h) => h.id === n.homeworkId)?.deadline || '' })), ...missing],
    students: students.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, group: s.group, coins: s.coins || 0 })),
    allStudents: [...db.students]
      .sort((a, b) => String(a.group || '').localeCompare(String(b.group || ''), undefined, { numeric: true }) || String(a.lastName || '').localeCompare(String(b.lastName || '')))
      .map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, group: s.group })),
  });
});

app.post('/api/teachers/:id/homework', (req, res) => {
  const db = getDB();
  const t = findTeacher(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Ustoz topilmadi' });
  const { title, subject, description, deadline, group, uploadRequired } = req.body || {};
  if (!title || !description) return res.status(400).json({ error: 'Nom va shartni kiriting' });
  const tGroups = teacherGroups(t);
  const hwGroup = group && tGroups.includes(group) ? group : tGroups[0];
  if (!hwGroup) return res.status(400).json({ error: "Ustozga sinf biriktirilmagan" });
  const hw = {
    id: uid('hw'),
    teacherId: t.id,
    group: hwGroup,
    subgroup: teacherIsSplit(t) ? (Number(t.subgroup) === 2 ? 2 : 1) : null,
    title,
    subject: subject || t.subject || '',
    description,
    deadline: deadline || '',
    uploadRequired: uploadRequired !== false,
    createdAt: new Date().toISOString(),
  };
  db.homeworks.push(hw);
  save();
  res.json(hw);
});

app.delete('/api/homework/:id', (req, res) => {
  const db = getDB();
  db.homeworks = db.homeworks.filter((h) => h.id !== req.params.id);
  db.submissions = db.submissions.filter((s) => s.homeworkId !== req.params.id);
  save();
  res.json({ ok: true });
});

app.put('/api/submissions/:id/check', (req, res) => {
  const db = getDB();
  const sub = db.submissions.find((x) => x.id === req.params.id);
  if (!sub) return res.status(404).json({ error: 'Topshiriq topilmadi' });
  const { status, comment, coins } = req.body || {};
  if (['accepted', 'not_done'].includes(status)) sub.status = status;
  sub.teacherComment = comment || '';
  sub.teacherCheckedAt = new Date().toISOString();
  // Uy ishi uchun tanga: ustoz beradi, 0 dan 10 gacha
  const c = Math.max(0, Math.min(10, Math.round(Number(coins) || 0)));
  const prev = Number(sub.coins) || 0;
  sub.coins = c;
  if (c !== prev) {
    const st = findStudent(db, sub.studentId);
    if (st) addCoins(db, st, c - prev, 'Uy ishi uchun ustoz tangasi');
  }
  save();
  res.json(sub);
});

// O'quvchi yuklamaydigan uy ishi uchun ustoz o'zi ball beradi (0 dan 10 gacha)
app.put('/api/homework/:id/grade', (req, res) => {
  const db = getDB();
  const hw = db.homeworks.find((h) => h.id === req.params.id);
  if (!hw) return res.status(404).json({ error: 'Uy ishi topilmadi' });
  if (hw.uploadRequired !== false) return res.status(400).json({ error: 'Bu uy ishini o\'quvchi yuklaydi' });
  const { studentId, coins, comment } = req.body || {};
  const st = findStudent(db, studentId);
  if (!st) return res.status(404).json({ error: "O'quvchi topilmadi" });
  const c = Math.max(0, Math.min(10, Math.round(Number(coins) || 0)));
  const now = new Date().toISOString();
  let sub = db.submissions
    .filter((x) => x.homeworkId === hw.id && x.studentId === st.id)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
  if (!sub) {
    sub = {
      id: uid('sub'),
      homeworkId: hw.id,
      studentId: st.id,
      group: st.group,
      text: '',
      fileName: '',
      fileUrl: '',
      aiResult: null,
      status: 'accepted',
      submittedAt: now,
      teacherComment: '',
    };
    db.submissions.push(sub);
  }
  sub.status = 'accepted';
  sub.teacherComment = comment || '';
  sub.teacherCheckedAt = now;
  const prev = Number(sub.coins) || 0;
  sub.coins = c;
  if (c !== prev) addCoins(db, st, c - prev, 'Uy ishi uchun ustoz tangasi');
  save();
  res.json(sub);
});

/* ---------------- Admin: students & teachers ---------------- */
app.get('/api/students', (_req, res) => res.json(getDB().students.map((s) => publicUser(s, 'student'))));
app.post('/api/students', (req, res) => {
  const db = getDB();
  const { firstName, lastName, login, password, group, missedDays, grades, subgroup, parentPhone } = req.body || {};
  if (!firstName || !lastName || !login || !password || !group || !String(parentPhone || '').trim()) {
    return res.status(400).json({ error: "Ism, familiya, login, parol, guruh va ota-ona telefonini kiriting" });
  }
  const taken =
    db.students.some((s) => s.login === login) ||
    db.teachers.some((t) => t.login === login) ||
    (db.admins || []).some((a) => a.login === login) ||
    login === db.settings.adminLogin;
  if (taken) return res.status(400).json({ error: "Bu login band" });
  const s = {
    id: uid('s'),
    firstName,
    lastName,
    login,
    password,
    group,
    subgroup: Number(subgroup) === 2 ? 2 : 1,
    parentPhone: String(parentPhone).trim(),
    missedDays: Number(missedDays) || 0,
    grades: grades || {},
    coins: 0,
    faceDescriptors: [],
    createdAt: new Date().toISOString(),
  };
  db.students.push(s);
  save();
  res.json(publicUser(s, 'student'));
});
app.put('/api/students/:id', (req, res) => {
  const db = getDB();
  const s = findStudent(db, req.params.id);
  if (!s) return res.status(404).json({ error: "O'quvchi topilmadi" });
  const { password, faceDescriptors, ...rest } = req.body || {};
  if (password) s.password = password;
  for (const k of ['firstName', 'lastName', 'login', 'group', 'grades', 'parentPhone']) {
    if (rest[k] !== undefined) s[k] = rest[k];
  }
  if (rest.subgroup !== undefined) s.subgroup = Number(rest.subgroup) === 2 ? 2 : 1;
  if (rest.missedDays !== undefined) s.missedDays = Number(rest.missedDays) || 0;
  if (rest.coins !== undefined) s.coins = Number(rest.coins) || 0;
  save();
  res.json(publicUser(s, 'student'));
});
app.delete('/api/students/:id', (req, res) => {
  const db = getDB();
  db.students = db.students.filter((s) => s.id !== req.params.id);
  save();
  res.json({ ok: true });
});

app.get('/api/teachers', (_req, res) => res.json(getDB().teachers.map((t) => publicUser(t, 'teacher'))));
app.post('/api/teachers', (req, res) => {
  const db = getDB();
  const { firstName, lastName, login, password, subject, groups, subgroup } = req.body || {};
  const gs = Array.isArray(groups) ? groups.filter((g) => GROUPS.includes(g)) : [];
  if (!firstName || !lastName || !login || !password || !subject || gs.length === 0) {
    return res.status(400).json({ error: "Ism, familiya, login, parol, fan va kamida bitta sinfni kiriting" });
  }
  const taken = db.students.some((s) => s.login === login) || db.teachers.some((t) => t.login === login) || (db.admins || []).some((a) => a.login === login) || login === db.settings.adminLogin;
  if (taken) return res.status(400).json({ error: 'Bu login band' });
  const t = {
    id: uid('t'),
    firstName,
    lastName,
    login,
    password,
    subject,
    groups: gs,
    subgroup: SPLIT_SUBJECTS.includes(subject) ? (Number(subgroup) === 2 ? 2 : 1) : null,
    group: gs[0],
    coins: 0,
    faceDescriptors: [],
    createdAt: new Date().toISOString(),
  };
  db.teachers.push(t);
  save();
  res.json(publicUser(t, 'teacher'));
});
app.put('/api/teachers/:id', (req, res) => {
  const db = getDB();
  const t = findTeacher(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Ustoz topilmadi' });
  const { password, ...rest } = req.body || {};
  if (password) t.password = password;
  for (const k of ['firstName', 'lastName', 'login', 'subject']) if (rest[k] !== undefined) t[k] = rest[k];
  if (rest.groups !== undefined) {
    const gs = Array.isArray(rest.groups) ? rest.groups.filter((g) => GROUPS.includes(g)) : [];
    if (gs.length === 0) return res.status(400).json({ error: 'Kamida bitta sinfni tanlang' });
    t.groups = gs;
    t.group = gs[0];
  }
  if (SPLIT_SUBJECTS.includes(t.subject)) {
    t.subgroup = Number(rest.subgroup ?? t.subgroup) === 2 ? 2 : 1;
  } else {
    t.subgroup = null;
  }
  save();
  res.json(publicUser(t, 'teacher'));
});
app.delete('/api/teachers/:id', (req, res) => {
  const db = getDB();
  db.teachers = db.teachers.filter((t) => t.id !== req.params.id);
  save();
  res.json({ ok: true });
});

/* ---------------- Adminlar: direktor, direktor o'rinbosari, dasturchi ---------------- */
app.get('/api/admins', (_req, res) => res.json((getDB().admins || []).map(adminPublic)));
app.post('/api/admins', (req, res) => {
  const db = getDB();
  const { firstName, lastName, login, password } = req.body || {};
  const role = req.body?.role === 'developer' ? 'developer' : 'admin';
  if (!ADMIN_ROLES.includes(role)) return res.status(400).json({ error: "Lavozim noto'g'ri" });
  const l = String(login || '').trim();
  if (!String(firstName || '').trim() || !l || !password) {
    return res.status(400).json({ error: "Ism, login, parol va lavozimni kiriting" });
  }
  const taken =
    (db.admins || []).some((a) => a.login === l) ||
    db.students.some((s) => s.login === l) ||
    db.teachers.some((t) => t.login === l) ||
    l === db.settings.adminLogin;
  if (taken) return res.status(400).json({ error: 'Bu login band' });
  const a = {
    id: uid('adm'),
    firstName: String(firstName).trim(),
    lastName: String(lastName || '').trim(),
    login: l,
    password: String(password),
    role,
    createdAt: new Date().toISOString(),
  };
  db.admins.push(a);
  save();
  res.json(adminPublic(a));
});
app.put('/api/admins/:id', (req, res) => {
  const db = getDB();
  const a = (db.admins || []).find((x) => x.id === req.params.id);
  if (!a) return res.status(404).json({ error: 'Admin topilmadi' });
  const { firstName, lastName, login, password, role } = req.body || {};
  if (login !== undefined && String(login).trim() && String(login).trim() !== a.login) {
    const l = String(login).trim();
    const taken =
      (db.admins || []).some((x) => x.id !== a.id && x.login === l) ||
      db.students.some((s) => s.login === l) ||
      db.teachers.some((t) => t.login === l) ||
      l === db.settings.adminLogin;
    if (taken) return res.status(400).json({ error: 'Bu login band' });
    a.login = l;
  }
  if (firstName !== undefined) a.firstName = String(firstName).trim();
  if (lastName !== undefined) a.lastName = String(lastName).trim();
  if (password) a.password = String(password);
  if (role !== undefined) {
    const nextRole = role === 'developer' ? 'developer' : 'admin';
    if (a.role === 'developer' && nextRole !== 'developer') {
      const devs = (db.admins || []).filter((x) => adminRoleOf(x) === 'developer');
      if (devs.length <= 1) return res.status(400).json({ error: "Kamida bitta dasturchi qolishi kerak" });
    }
    a.role = nextRole;
  }
  save();
  res.json(adminPublic(a));
});
app.delete('/api/admins/:id', (req, res) => {
  const db = getDB();
  const a = (db.admins || []).find((x) => x.id === req.params.id);
  if (!a) return res.status(404).json({ error: 'Admin topilmadi' });
  if (adminRoleOf(a) === 'developer' && (db.admins || []).filter((x) => adminRoleOf(x) === 'developer').length <= 1) {
    return res.status(400).json({ error: "Kamida bitta dasturchi qolishi kerak" });
  }
  db.admins = db.admins.filter((x) => x.id !== a.id);
  save();
  res.json({ ok: true });
});

/* ---------------- Davomat (Face ID + uydan rasm + Telegram) ---------------- */
function tashkentNow() {
  const d = new Date(Date.now() + 5 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  };
}

// Davomat vaqtiga qarab holat: 04:00-09:00 keldi, 09:00-12:15 kech qoldi, 12:15-19:00 ketdi
function attendanceStatus(time) {
  const [h, m] = String(time || '').split(':').map(Number);
  const mins = (h || 0) * 60 + (m || 0);
  if (mins >= 240 && mins < 540) return { key: 'keldi', label: 'keldi', icon: '✅' };
  if (mins >= 540 && mins < 735) return { key: 'kech_qoldi', label: 'kech qoldi', icon: '⏰' };
  if (mins >= 735 && mins < 1140) return { key: 'ketdi', label: 'ketdi', icon: '🚪' };
  return { key: 'marked', label: 'davomat qilindi', icon: '📷' };
}

// Davomat rasmlari 24 soatdan keyin o'chiriladi (baza va uploads dan)
function cleanupOldAttendance(db) {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const keep = [];
  let removed = 0;
  for (const r of db.attendance || []) {
    const t = Date.parse(r.at || '');
    if (Number.isFinite(t) && t < cutoff) {
      removed++;
      if (r.photoUrl && r.photoUrl.startsWith('/uploads/')) {
        try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(r.photoUrl))); } catch { /* fayl yo'q */ }
      }
    } else {
      keep.push(r);
    }
  }
  if (removed) {
    db.attendance = keep;
    save();
  }
  return removed;
}

function enrichAttendance(db, rec) {
  if (rec.personType === 'teacher') {
    const t = findTeacher(db, rec.teacherId);
    return {
      ...rec,
      studentName: t ? `${t.firstName} ${t.lastName}` : 'Ustoz',
    };
  }
  const s = findStudent(db, rec.studentId);
  return {
    ...rec,
    studentName: s ? `${s.firstName} ${s.lastName}` : "O'quvchi",
  };
}

// Bitta guruh uchun kunlik davomat hisoboti: foiz, kelmaganlar, kech qolganlar
function buildAttendanceReport(db, date, group) {
  const students = (db.students || []).filter((s) => s.group === group);
  const total = students.length;
  const recs = db.attendance.filter((r) => r.date === date && r.personType !== 'teacher' && r.group === group);
  const byStudent = new Map();
  for (const r of recs) {
    if (!byStudent.has(r.studentId)) byStudent.set(r.studentId, []);
    byStudent.get(r.studentId).push(r);
  }
  const keldi = [], kech = [], left = [], kelmadi = [];
  for (const s of students) {
    const name = `${s.firstName} ${s.lastName}`;
    const list = byStudent.get(s.id) || [];
    const statuses = list.map((r) => r.status || 'marked');
    if (statuses.length === 0) kelmadi.push(name);
    else if (statuses.includes('keldi')) keldi.push(name);
    else if (statuses.includes('kech_qoldi')) kech.push(name);
    else if (statuses.includes('ketdi')) left.push(name);
    else keldi.push(name);
  }
  const present = keldi.length + kech.length + left.length;
  return {
    date,
    group,
    total,
    present,
    keldi: keldi.length,
    late: kech.length,
    left: left.length,
    absent: kelmadi.length,
    percent: total ? Math.round((present / total) * 100) : 0,
    keldiList: keldi,
    lateList: kech,
    leftList: left,
    absentList: kelmadi,
    records: recs.length,
  };
}

function formatAttendanceReport(rep) {
  const lines = [
    `📊 Davomat hisoboti — ${rep.group} (${rep.date})`,
    `👥 Jami o'quvchi: ${rep.total}`,
    `✅ Keldi: ${rep.keldi}`,
    `⏰ Kech qoldi: ${rep.late}`,
    `🚪 Ketdi: ${rep.left}`,
    `❌ Kelmadi: ${rep.absent}`,
    `📈 Davomat foizi: ${rep.percent}%`,
  ];
  if (rep.absentList.length) lines.push('', `❌ Kelmaganlar: ${rep.absentList.join(', ')}`);
  if (rep.lateList.length) lines.push(`⏰ Kech qolganlar: ${rep.lateList.join(', ')}`);
  if (rep.leftList.length) lines.push(`🚪 Ketganlar: ${rep.leftList.join(', ')}`);
  return lines.join('\n');
}

async function sendDailyAttendanceReports() {
  const db = getDB();
  const { date, time } = tashkentNow();
  if (time < '16:00') return;
  db.attendanceReports ??= {};
  if (db.attendanceReports[date]) return;
  const reports = GROUPS.map((g) => buildAttendanceReport(db, date, g)).filter((r) => r.total > 0);
  const token = db.settings.telegramToken || process.env.TELEGRAM_BOT_TOKEN || '';
  for (const rep of reports) {
    const chatId = db.settings.telegramGroups?.[rep.group] || '';
    const tg = await sendTelegramMessage({ token, chatId, text: formatAttendanceReport(rep) });
    rep.telegram = tg.ok ? 'sent' : tg.status;
  }
  db.attendanceReports[date] = reports;
  save();
}

// Davomat yozuvini saqlaydi, rasmni Telegramga yuboradi
async function saveAttendance(db, { isTeacher, person, image, kind }) {
  const img = String(image || '');
  const m = img.match(/^data:image\/(jpeg|jpg|png);base64,(.+)$/);
  if (!m) return { error: 'Rasm yuborilmadi' };
  const buf = Buffer.from(m[2], 'base64');
  const fileName = uid('att') + '.jpg';
  fs.writeFileSync(path.join(UPLOAD_DIR, fileName), buf);

  const { date, time } = tashkentNow();
  const st = attendanceStatus(time);
  let eventKind, status, icon, label;
  if (isTeacher) {
    eventKind = 'teacher';
    status = st.key;
    icon = st.icon;
    label = st.label;
  } else if (kind === 'face_login') {
    eventKind = 'face_login';
    status = '';
    icon = '✅';
    label = 'Face ID bilan kirdi';
  } else if (kind === 'home') {
    eventKind = 'home';
    status = '';
    icon = '📸';
    label = 'uydan rasm yubordi';
  } else {
    eventKind = 'marked';
    status = st.key;
    icon = st.icon;
    label = st.label;
  }
  const group = isTeacher ? (person.groups?.[0] || '') : person.group;
  const groupText = isTeacher ? (person.subject || 'Ustoz') : person.group;
  const caption = `${icon} ${person.firstName} ${person.lastName} (${groupText}) — ${label}\n🕒 ${date} ${time}`;

  const token = db.settings.telegramToken || process.env.TELEGRAM_BOT_TOKEN || '';
  const chatId = isTeacher
    ? (db.settings.telegramGroups?.teachers || '')
    : (db.settings.telegramGroups?.[person.group] || '');
  const tg = await sendTelegramPhoto({ token, chatId, caption, photoBuffer: buf });

  const rec = {
    id: uid('att'),
    studentId: isTeacher ? null : person.id,
    teacherId: isTeacher ? person.id : null,
    personType: isTeacher ? 'teacher' : 'student',
    group,
    kind: eventKind,
    status,
    date,
    time,
    at: new Date().toISOString(),
    photoUrl: '/uploads/' + fileName,
    telegram: tg.ok ? 'sent' : tg.status,
    telegramError: tg.error || '',
  };
  db.attendance.push(rec);
  save();
  return { record: enrichAttendance(db, rec), telegram: tg, user: publicUser(person, isTeacher ? 'teacher' : 'student') };
}

app.post('/api/attendance/mark', async (req, res) => {
  const db = getDB();
  const { studentId, teacherId, kind, image, descriptor } = req.body || {};
  const isTeacher = !studentId && Boolean(teacherId);
  const s = isTeacher ? null : findStudent(db, studentId);
  const t = isTeacher ? findTeacher(db, teacherId) : null;
  if (isTeacher && !t) return res.status(404).json({ error: 'Ustoz topilmadi' });
  if (!isTeacher && !s) return res.status(404).json({ error: "O'quvchi topilmadi" });

  // Yuzni tekshirish: Face ID ulangan bo'lsa, rasm shu o'quvchiga mos kelishi kerak
  if (s && Array.isArray(descriptor) && descriptor.length === 128) {
    if (s.faceDescriptors?.length) {
      const best = Math.min(...s.faceDescriptors.map((d) => dist(descriptor, d)));
      if (best > 0.5) return res.status(400).json({ error: "Yuz o'quvchining Face ID siga mos kelmadi" });
    } else {
      s.faceDescriptors = [descriptor];
    }
  }

  const out = await saveAttendance(db, { isTeacher, person: isTeacher ? t : s, image, kind });
  if (out.error) return res.status(400).json({ error: out.error });
  res.json(out);
});

// Face ID orqali davomat: yuz taniladi, davomat yoziladi va Telegramga yuboriladi
app.post('/api/attendance/face', async (req, res) => {
  const db = getDB();
  const { descriptor, image, teacherId } = req.body || {};
  if (!Array.isArray(descriptor) || descriptor.length !== 128) {
    return res.status(400).json({ error: "Yuz ma'lumoti noto'g'ri" });
  }
  const img = String(image || '');
  if (!/^data:image\/(jpeg|jpg|png);base64,/.test(img)) return res.status(400).json({ error: 'Rasm yuborilmadi' });

  let best = null;
  const check = (list, role) => {
    for (const u of list) {
      for (const d of u.faceDescriptors || []) {
        const dd = dist(descriptor, d);
        if (dd < 0.5 && (!best || dd < best.dd)) best = { u, role, dd };
      }
    }
  };
  if (teacherId) {
    // Ustoz faqat o'z o'quvchilariga davomat qila oladi
    const t = findTeacher(db, teacherId);
    if (!t) return res.status(404).json({ error: 'Ustoz topilmadi' });
    check(teacherStudents(db, t), 'student');
  } else {
    check(db.students, 'student');
    check(db.teachers, 'teacher');
  }
  if (!best) return res.status(401).json({ error: "Yuz tanilmadi. Avval Face ID ni ro'yxatga oling." });

  const isTeacher = best.role === 'teacher';
  const out = await saveAttendance(db, { isTeacher, person: best.u, image: img, kind: isTeacher ? 'teacher' : 'marked' });
  if (out.error) return res.status(400).json({ error: out.error });
  res.json({ ...out, role: best.role });
});

app.get('/api/attendance', (req, res) => {
  const db = getDB();
  cleanupOldAttendance(db);
  const { studentId, group, date } = req.query;
  let list = [...db.attendance];
  if (studentId) list = list.filter((r) => r.studentId === studentId);
  if (group) list = list.filter((r) => r.group === group);
  if (date) list = list.filter((r) => r.date === date);
  list.sort((a, b) => b.at.localeCompare(a.at));
  res.json({
    records: list.slice(0, 300).map((r) => enrichAttendance(db, r)),
    today: tashkentNow().date,
    telegramConfigured: Boolean((db.settings.telegramToken || process.env.TELEGRAM_BOT_TOKEN) && Object.values(db.settings.telegramGroups || {}).some(Boolean)),
  });
});

app.get('/api/attendance/reports', (req, res) => {
  const db = getDB();
  cleanupOldAttendance(db);
  const date = req.query.date || tashkentNow().date;
  const onlyGroup = req.query.group || '';
  const reports = GROUPS
    .filter((g) => !onlyGroup || g === onlyGroup)
    .map((g) => buildAttendanceReport(db, date, g))
    .filter((r) => r.total > 0);
  res.json({ date, afterTime: tashkentNow().time >= '16:00', reports });
});

app.get('/api/teachers/:id/attendance', (req, res) => {
  const db = getDB();
  cleanupOldAttendance(db);
  const t = findTeacher(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Ustoz topilmadi' });
  const { date } = req.query;
  const today = tashkentNow().date;
  const day = date || today;
  const students = teacherStudents(db, t);
  const ids = new Set(students.map((s) => s.id));
  const all = db.attendance.filter((r) => ids.has(r.studentId) && r.date === day).sort((a, b) => b.at.localeCompare(a.at));
  const tGroups = teacherGroups(t);
  const tSplit = teacherIsSplit(t);
  res.json({
    group: tGroups[0] || '',
    groupLabel: tGroups.join(', ') + (tSplit ? ` • ${Number(t.subgroup) === 2 ? 2 : 1}-guruh` : ''),
    date: day,
    today,
    records: all.map((r) => enrichAttendance(db, r)),
    presentToday: [...new Set(all.map((r) => r.studentId))].length,
    studentsCount: students.length,
    students: students.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}` })),
    reports: [...new Set(tGroups)].map((g) => buildAttendanceReport(db, day, g)).filter((r) => r.total > 0),
  });
});

/* ---------------- BSB / CHSB natijalari: 1 ball = 1 tanga ---------------- */
function registerResultRoutes(apiPath, dbKey, label) {
  app.get(apiPath, (req, res) => {
    const db = getDB();
    const { studentId, group } = req.query;
    let list = [...(db[dbKey] || [])];
    if (studentId) list = list.filter((r) => r.studentId === studentId);
    if (group) list = list.filter((r) => r.group === group);
    list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt.localeCompare(a.createdAt));
    res.json(list.map((r) => {
      const s = findStudent(db, r.studentId);
      return { ...r, studentName: s ? `${s.firstName} ${s.lastName}` : "O'quvchi", group: s?.group || r.group };
    }));
  });
  app.post(apiPath, upload.single('photo'), (req, res) => {
    const db = getDB();
    const { studentId, subject, score, date } = req.body || {};
    const s = findStudent(db, studentId);
    if (!s) return res.status(404).json({ error: "O'quvchi topilmadi" });
    const ball = Math.round(Number(score));
    if (!Number.isFinite(ball) || ball < 0 || ball > 100) return res.status(400).json({ error: "Ball 0 dan 100 gacha bo'lishi kerak" });
    const rec = {
      id: uid(label.toLowerCase()),
      studentId: s.id,
      group: s.group,
      subject: subject || label,
      score: ball,
      date: date || tashkentNow().date,
      photoUrl: req.file ? '/uploads/' + req.file.filename : '',
      createdAt: new Date().toISOString(),
    };
    db[dbKey].push(rec);
    if (ball > 0) addCoins(db, s, ball, `${label}: ${rec.subject} (${ball} ball)`);
    save();
    res.json({ ...rec, studentName: `${s.firstName} ${s.lastName}`, coinsAwarded: ball });
  });
  app.delete(apiPath + '/:id', (req, res) => {
    const db = getDB();
    const rec = db[dbKey].find((r) => r.id === req.params.id);
    if (!rec) return res.status(404).json({ error: 'Natija topilmadi' });
    const s = findStudent(db, rec.studentId);
    if (s && rec.score > 0) s.coins = Math.max(0, (s.coins || 0) - rec.score);
    db[dbKey] = db[dbKey].filter((r) => r.id !== rec.id);
    save();
    res.json({ ok: true });
  });
}
registerResultRoutes('/api/bsb-results', 'bsbResults', 'BSB');
registerResultRoutes('/api/chsb-results', 'chsbResults', 'CHSB');

/* ---------------- Sinf rahbarlari ---------------- */
app.get('/api/class-teachers', (_req, res) => {
  const db = getDB();
  res.json({
    classTeachers: db.classTeachers || {},
    groups: GROUPS,
    teachers: db.teachers.map((t) => ({ id: t.id, name: `${t.firstName} ${t.lastName}`, subject: t.subject || '' })),
  });
});
app.put('/api/class-teachers', (req, res) => {
  const db = getDB();
  const { classTeachers } = req.body || {};
  if (!classTeachers || typeof classTeachers !== 'object') return res.status(400).json({ error: "Ma'lumot noto'g'ri" });
  const clean = {};
  for (const g of GROUPS) {
    const id = classTeachers[g];
    if (id && db.teachers.some((t) => t.id === id)) clean[g] = id;
  }
  db.classTeachers = clean;
  save();
  res.json({ classTeachers: clean });
});

/* ---------------- Sinf nazorati (sinf rahbari uchun) ---------------- */
app.get('/api/teachers/:id/class', (req, res) => {
  const db = getDB();
  const t = findTeacher(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Ustoz topilmadi' });
  const myGroups = GROUPS.filter((g) => db.classTeachers?.[g] === t.id);
  const today = tashkentNow().date;
  const date = req.query.date || today;
  const classes = myGroups.map((group) => {
    const students = db.students
      .filter((s) => s.group === group)
      .sort((a, b) =>
        String(a.lastName || '').localeCompare(String(b.lastName || ''), 'uz') ||
        String(a.firstName || '').localeCompare(String(b.firstName || ''), 'uz'));
    const recs = db.attendance.filter((r) => r.date === date && r.personType !== 'teacher' && r.group === group);
    const early = [], late = [], left = [], absent = [];
    const list = students.map((s) => {
      const visible = db.homeworks.filter((h) => studentSeesHomework(s, h));
      const doneIds = new Set(
        db.submissions.filter((x) => x.studentId === s.id && x.status === 'accepted').map((x) => x.homeworkId)
      );
      const homeworkDone = visible.filter((h) => doneIds.has(h.id)).length;
      const chsb = (db.chsbAttempts || [])
        .filter((a) => a.studentId === s.id)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      const chsbAvg = chsb.length ? Math.round(chsb.reduce((n, a) => n + (a.percent || 0), 0) / chsb.length) : null;
      const bsb = (db.bsbResults || [])
        .filter((r) => r.studentId === s.id)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const srecs = recs.filter((r) => r.studentId === s.id).sort((a, b) => (a.at || '').localeCompare(b.at || ''));
      let todayStatus = 'absent';
      if (srecs.some((r) => r.status === 'keldi')) todayStatus = 'keldi';
      else if (srecs.some((r) => r.status === 'kech_qoldi')) todayStatus = 'kech_qoldi';
      else if (srecs.some((r) => r.status === 'ketdi')) todayStatus = 'ketdi';
      else if (srecs.length) todayStatus = 'marked';
      const first = srecs.find((r) => r.status === todayStatus) || srecs[0] || null;
      const name = `${s.firstName} ${s.lastName}`;
      if (todayStatus === 'absent') absent.push(name);
      else if (todayStatus === 'keldi') early.push({ name, time: first?.time || '' });
      else if (todayStatus === 'kech_qoldi') late.push({ name, time: first?.time || '' });
      else if (todayStatus === 'ketdi') left.push({ name, time: first?.time || '' });
      return {
        id: s.id,
        firstName: s.firstName,
        lastName: s.lastName,
        name,
        parentPhone: s.parentPhone || '',
        subgroup: s.subgroup || 1,
        coins: s.coins || 0,
        homeworkDone,
        homeworkTotal: visible.length,
        chsbCount: chsb.length,
        chsbAvg,
        chsbLast: chsb.slice(0, 3).map((a) => ({
          title: a.testTitle || '',
          percent: a.percent || 0,
          correct: a.correct || 0,
          total: a.total || 0,
          createdAt: a.createdAt || '',
        })),
        bsbLast: bsb.slice(0, 3).map((r) => ({ subject: r.subject || '', score: r.score || 0, date: r.date || '' })),
        todayStatus,
        todayTime: first?.time || '',
      };
    });
    return {
      group,
      date,
      today: { total: students.length, present: early.length + late.length + left.length, early, late, left, absent },
      students: list,
    };
  });
  res.json({ teacher: `${t.firstName} ${t.lastName}`, groups: myGroups, date, classes });
});

/* ---------------- Bildirishnomalar (ustoz va admin yozadi, o'quvchi taklifnoma yuboradi) ---------------- */
const NOTIF_KINDS = ['info', 'warning', 'complaint'];

app.get('/api/notifications', (req, res) => {
  const db = getDB();
  const { role, id, category, tab } = req.query;
  let list = [...(db.notifications || [])];
  if (tab === 'admin') {
    if (category === 'taklif') list = list.filter((n) => n.category === 'taklif');
    else if (category === 'notice') list = list.filter((n) => n.category !== 'taklif');
  } else {
    list = list.filter((n) => n.toRole === role && n.toId === id);
  }
  list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const unread = (tab === 'admin' && !category ? db.notifications || [] : list).filter((n) => !n.read).length;
  res.json({ list, unread });
});

app.post('/api/notifications', (req, res) => {
  const db = getDB();
  const { fromRole, fromId, toRole, kind, group, studentId, teacherId, text } = req.body || {};
  const body = String(text || '').trim();
  if (!body) return res.status(400).json({ error: 'Xabar matnini yozing' });
  const now = new Date().toISOString();

  if (fromRole === 'student') {
    const s = findStudent(db, fromId);
    if (!s) return res.status(404).json({ error: "O'quvchi topilmadi" });
    if (!['suggestion', 'complaint'].includes(kind)) return res.status(400).json({ error: "Taklifnoma turini tanlang" });
    const n = {
      id: uid('n'),
      category: 'taklif',
      kind,
      fromRole: 'student',
      fromId: s.id,
      fromName: `${s.firstName} ${s.lastName}`,
      group: s.group,
      studentId: s.id,
      toRole: 'admin',
      toId: 'admin',
      toName: 'Admin',
      text: body,
      read: false,
      createdAt: now,
    };
    db.notifications.push(n);
    save();
    return res.json(n);
  }

  const isAdminSender = fromRole === 'admin' || fromRole === 'developer';
  if (!['teacher', 'admin', 'developer'].includes(fromRole)) return res.status(403).json({ error: "Bildirishnoma yozish huquqi yo'q" });
  if (!NOTIF_KINDS.includes(kind)) return res.status(400).json({ error: "Bildirishnoma turi noto'g'ri" });

  let fromName = 'Admin';
  let senderId = 'admin';
  if (fromRole === 'teacher') {
    const teacher = findTeacher(db, fromId);
    if (!teacher) return res.status(404).json({ error: 'Ustoz topilmadi' });
    fromName = `${teacher.firstName} ${teacher.lastName}`;
    senderId = teacher.id;
  } else if (fromRole === 'developer') {
    const adm = (db.admins || []).find((x) => x.id === fromId);
    fromName = adm ? (`${adm.firstName} ${adm.lastName}`.trim() || 'Dasturchi') : 'Dasturchi';
    senderId = adm ? adm.id : 'admin';
  } else if (fromRole === 'admin') {
    const adm = (db.admins || []).find((x) => x.id === fromId);
    fromName = adm ? (`${adm.firstName} ${adm.lastName}`.trim() || 'Admin') : 'Admin';
    senderId = adm ? adm.id : 'admin';
  }

  const n = {
    id: uid('n'),
    category: 'notice',
    kind,
    fromRole,
    fromId: senderId,
    fromName,
    group: '',
    studentId: null,
    text: body,
    read: false,
    createdAt: now,
  };

  if (toRole === 'admin') {
    if (fromRole !== 'teacher') return res.status(400).json({ error: 'Adminga faqat ustoz yozadi' });
    n.toRole = 'admin';
    n.toId = 'admin';
    n.toName = 'Admin';
  } else if (toRole === 'student') {
    const s = findStudent(db, studentId);
    if (!s) return res.status(404).json({ error: "O'quvchi topilmadi" });
    n.toRole = 'student';
    n.toId = s.id;
    n.toName = `${s.firstName} ${s.lastName}`;
    n.group = s.group;
    n.studentId = s.id;
  } else if (toRole === 'teacher') {
    if (!isAdminSender) return res.status(400).json({ error: 'Ustozga faqat admin yozadi' });
    const st = findTeacher(db, teacherId);
    if (!st) return res.status(404).json({ error: 'Ustoz topilmadi' });
    n.toRole = 'teacher';
    n.toId = st.id;
    n.toName = `${st.firstName} ${st.lastName}`;
    n.group = group || '';
  } else {
    return res.status(400).json({ error: "Kimga yuborishni tanlang" });
  }

  db.notifications.push(n);
  save();
  res.json(n);
});

app.post('/api/notifications/read', (req, res) => {
  const db = getDB();
  const { role, id, tab, category } = req.body || {};
  let changed = false;
  for (const n of db.notifications || []) {
    if (n.read) continue;
    const match =
      tab === 'admin'
        ? category === 'taklif'
          ? n.category === 'taklif'
          : n.category !== 'taklif'
        : n.toRole === role && n.toId === id;
    if (match) {
      n.read = true;
      changed = true;
    }
  }
  if (changed) save();
  res.json({ ok: true });
});

// Dasturchi bildirishnoma xabarini o'chiradi
app.delete('/api/notifications/:id', (req, res) => {
  const db = getDB();
  const before = (db.notifications || []).length;
  db.notifications = (db.notifications || []).filter((n) => n.id !== req.params.id);
  if (db.notifications.length === before) return res.status(404).json({ error: 'Xabar topilmadi' });
  save();
  res.json({ ok: true });
});

/* ---------------- Umumiy chat (faqat dasturchilar uchun) ---------------- */
function chatBlockKey(role, id) {
  return `${role}:${id}`;
}
app.get('/api/chat', (_req, res) => {
  const db = getDB();
  const list = [...(db.chat || [])]
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
    .slice(-200);
  res.json(list);
});
app.post('/api/chat', (req, res) => {
  const db = getDB();
  const { role, authorId, text } = req.body || {};
  const msg = String(text || '').trim();
  if (!msg) return res.status(400).json({ error: 'Xabar yozing' });
  if (role !== 'developer') return res.status(403).json({ error: 'Umumiy chat faqat dasturchilar uchun' });
  const key = chatBlockKey('developer', authorId);
  if ((db.chatBlocked || []).some((b) => b.key === key)) {
    return res.status(403).json({ error: 'Siz umumiy chatda bloklangansiz' });
  }
  const adm = (db.admins || []).find((a) => a.id === authorId);
  const name = adm ? (`${adm.firstName} ${adm.lastName}`.trim() || 'Dasturchi') : 'Dasturchi';
  const item = {
    id: uid('msg'),
    role,
    authorId: adm ? adm.id : 'admin',
    name,
    text: msg.slice(0, 2000),
    createdAt: new Date().toISOString(),
  };
  db.chat.push(item);
  save();
  res.json(item);
});
app.get('/api/chat/blocked', (_req, res) => res.json(getDB().chatBlocked || []));
app.post('/api/chat/block', (req, res) => {
  const db = getDB();
  const { role, id, name } = req.body || {};
  if (!role || !id) return res.status(400).json({ error: "Kimni bloklashni tanlang" });
  if (role === 'developer') return res.status(400).json({ error: "Dasturchini bloklab bo'lmaydi" });
  const key = chatBlockKey(role, id);
  db.chatBlocked ??= [];
  if (!db.chatBlocked.some((b) => b.key === key)) {
    db.chatBlocked.push({ key, role, id, name: name || '', at: new Date().toISOString() });
    save();
  }
  res.json(db.chatBlocked);
});
app.post('/api/chat/unblock', (req, res) => {
  const db = getDB();
  const { key } = req.body || {};
  db.chatBlocked = (db.chatBlocked || []).filter((b) => b.key !== key);
  save();
  res.json(db.chatBlocked);
});
app.delete('/api/chat/:id', (req, res) => {
  const db = getDB();
  db.chat = (db.chat || []).filter((m) => m.id !== req.params.id);
  save();
  res.json({ ok: true });
});

/* ---------------- Bellashuv (har kuni 18:00-18:10 ro'yxat, 10 savol) ---------------- */
function tashkentParts() {
  const d = new Date(Date.now() + 5 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
  const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((tmp - yearStart) / 86400000 + 1) / 7);
  return {
    date,
    minutes,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
    weekKey: `${tmp.getUTCFullYear()}-W${pad(week)}`,
  };
}
function contestOpen(p) {
  return p.minutes >= 18 * 60 && p.minutes < 18 * 60 + 10;
}
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function makeQuestion(question, correctText, wrongPool, subject, group, source) {
  const wrongs = shuffle([...new Set(wrongPool.filter((x) => x && x !== correctText))]).slice(0, 3);
  while (wrongs.length < 3) wrongs.push('Boshqa javob ' + (wrongs.length + 1));
  const options = shuffle([correctText, ...wrongs]);
  return { question, options, correct: options.indexOf(correctText), subject, group, source };
}
function buildQuestionPool(db, student) {
  const pool = [];
  for (const q of db.quizQuestions || []) {
    if (q.group && q.group !== 'all' && q.group !== student.group) continue;
    if (Array.isArray(q.options) && q.options.length >= 2) {
      pool.push({
        question: q.question,
        options: q.options.slice(0, 4),
        correct: Math.max(0, Math.min(q.options.length - 1, Number(q.correct) || 0)),
        subject: q.subject || '',
        group: q.group || 'all',
        source: 'admin',
      });
    }
  }
  for (const type of ['bsb', 'chsb']) {
    for (const it of db.prep?.[type] || []) {
      if (it.subject) {
        pool.push(makeQuestion(`«${it.title}» (${type.toUpperCase()}) materiali qaysi fanga tegishli?`, it.subject, SUBJECTS, it.subject, 'all', type));
      }
    }
  }
  for (const m of db.mocks || []) {
    if (m.group && m.group !== 'all' && m.group !== student.group) continue;
    const groupLabel = m.group === 'all' ? 'Barcha guruhlar' : m.group;
    pool.push(makeQuestion(`«${m.title}» mock imtihoni qaysi sinf/guruh uchun?`, groupLabel, [...GROUPS, 'Barcha guruhlar'], m.subject || '', m.group || 'all', 'mock'));
    if (m.subject) {
      pool.push(makeQuestion(`«${m.title}» mock imtihoni qaysi fanga tegishli?`, m.subject, SUBJECTS, m.subject, m.group || 'all', 'mock'));
    }
  }
  return pool;
}
function finalizeContests(db) {
  const today = tashkentParts().date;
  const byDate = {};
  for (const a of db.contestAttempts || []) {
    if (a.score === null || a.score === undefined || a.awarded) continue;
    if (a.date >= today) continue;
    (byDate[a.date] ||= []).push(a);
  }
  let changed = false;
  for (const list of Object.values(byDate)) {
    list.sort((a, b) => b.score - a.score || (a.submittedAt || '').localeCompare(b.submittedAt || ''));
    const prizes = [30, 20, 10];
    list.forEach((a, i) => {
      const prize = i < 3 ? prizes[i] : a.score;
      const bonus = Math.max(0, prize - (a.coins || 0));
      if (bonus > 0) {
        const s = findStudent(db, a.studentId);
        if (s) addCoins(db, s, bonus, `Bellashuv (${a.date}) ${i + 1}-o'rin`);
      }
      a.place = i + 1;
      a.prize = prize;
      a.awarded = true;
      changed = true;
    });
  }
  if (changed) save();
}
app.get('/api/contest/status', (req, res) => {
  const db = getDB();
  finalizeContests(db);
  const p = tashkentParts();
  const { studentId } = req.query;
  const attempt = studentId ? db.contestAttempts.find((a) => a.studentId === studentId && a.date === p.date) : null;
  const weekAttempts = (db.contestAttempts || [])
    .filter((a) => a.weekKey === p.weekKey && a.score !== null && a.score !== undefined)
    .sort((a, b) => b.score - a.score || (a.submittedAt || '').localeCompare(b.submittedAt || ''));
  const leaderboard = weekAttempts.slice(0, 20).map((a, i) => {
    const s = findStudent(db, a.studentId);
    return {
      place: i + 1,
      studentId: a.studentId,
      name: s ? `${s.firstName} ${s.lastName}` : "O'quvchi",
      group: s?.group || a.group,
      score: a.score,
      date: a.date,
      prize: a.prize || 0,
    };
  });
  res.json({
    open: contestOpen(p),
    date: p.date,
    time: p.time,
    weekKey: p.weekKey,
    opensAt: '18:00',
    closesAt: '18:10',
    registered: Boolean(attempt),
    submitted: attempt ? attempt.score !== null && attempt.score !== undefined : false,
    attempt: attempt
      ? { id: attempt.id, score: attempt.score, coins: attempt.coins || 0, prize: attempt.prize || 0, place: attempt.place || 0, submittedAt: attempt.submittedAt || '' }
      : null,
    leaderboard,
  });
});
app.post('/api/contest/register', (req, res) => {
  const db = getDB();
  finalizeContests(db);
  const { studentId } = req.body || {};
  const s = findStudent(db, studentId);
  if (!s) return res.status(404).json({ error: "O'quvchi topilmadi" });
  const p = tashkentParts();
  if (!contestOpen(p)) return res.status(400).json({ error: "Ro'yxatdan o'tish faqat har kuni 18:00 dan 18:10 gacha ochiq" });
  let attempt = db.contestAttempts.find((a) => a.studentId === s.id && a.date === p.date);
  if (!attempt) {
    const pool = buildQuestionPool(db, s);
    if (pool.length === 0) return res.status(400).json({ error: "Hozircha bellashuv savollari yo'q" });
    const picked = [];
    let shuffled = shuffle(pool);
    while (picked.length < 10) {
      if (shuffled.length === 0) shuffled = shuffle(pool);
      picked.push(shuffled.shift());
    }
    attempt = {
      id: uid('ct'),
      studentId: s.id,
      group: s.group,
      date: p.date,
      weekKey: p.weekKey,
      registeredAt: new Date().toISOString(),
      questions: picked,
      answers: null,
      score: null,
      coins: 0,
      awarded: false,
    };
    db.contestAttempts.push(attempt);
    save();
  }
  res.json({ attempt: { id: attempt.id, date: attempt.date, questions: attempt.questions.map((q) => ({ question: q.question, options: q.options })) } });
});
app.post('/api/contest/submit', (req, res) => {
  const db = getDB();
  const { studentId, answers } = req.body || {};
  const s = findStudent(db, studentId);
  if (!s) return res.status(404).json({ error: "O'quvchi topilmadi" });
  const p = tashkentParts();
  const attempt = db.contestAttempts.find((a) => a.studentId === s.id && a.date === p.date);
  if (!attempt) return res.status(400).json({ error: "Avval bellashuvga ro'yxatdan o'ting" });
  if (attempt.score !== null && attempt.score !== undefined) return res.status(400).json({ error: 'Siz bugun allaqachon qatnashgansiz' });
  const ans = Array.isArray(answers) ? answers : [];
  let score = 0;
  attempt.questions.forEach((q, i) => {
    if (Number(ans[i]) === Number(q.correct)) score++;
  });
  attempt.answers = ans.map((x) => Number(x));
  attempt.score = score;
  attempt.submittedAt = new Date().toISOString();
  attempt.coins = score;
  if (score > 0) addCoins(db, s, score, `Bellashuv: ${score}/10 to'g'ri javob`);
  save();
  res.json({ score, total: attempt.questions.length, coins: score, message: "Natija saqlandi. Top 3 uchun qo'shimcha tangalar kun oxirida qo'shiladi." });
});
app.get('/api/quiz-questions', (_req, res) => res.json(getDB().quizQuestions || []));
app.post('/api/quiz-questions', (req, res) => {
  const db = getDB();
  const { question, options, correct, subject, group } = req.body || {};
  const opts = Array.isArray(options) ? options.map((x) => String(x || '').trim()).filter(Boolean) : [];
  if (!question || opts.length < 2) return res.status(400).json({ error: 'Savol va kamida 2 ta variant kiriting' });
  const q = {
    id: uid('q'),
    question: String(question).trim(),
    options: opts.slice(0, 4),
    correct: Math.max(0, Math.min(opts.length - 1, Number(correct) || 0)),
    subject: subject || '',
    group: group || 'all',
  };
  db.quizQuestions.push(q);
  save();
  res.json(q);
});
app.delete('/api/quiz-questions/:id', (req, res) => {
  const db = getDB();
  db.quizQuestions = (db.quizQuestions || []).filter((q) => q.id !== req.params.id);
  save();
  res.json({ ok: true });
});

/* ---------------- CHSB testlar (birlashgan fanlar + AI import) ---------------- */
function chsbSubjectCounts(questions) {
  const counts = {};
  for (const q of questions || []) {
    const s = q.subject || 'Boshqa';
    counts[s] = (counts[s] || 0) + 1;
  }
  return counts;
}
app.get('/api/chsb-tests', (req, res) => {
  const db = getDB();
  const { group, admin } = req.query;
  let list = [...(db.chsbTests || [])];
  if (group) list = list.filter((t) => !t.group || t.group === 'all' || t.group === group);
  list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  res.json(list.map((t) => ({
    id: t.id,
    title: t.title,
    group: t.group || 'all',
    subjects: t.subjects || [],
    subjectCounts: chsbSubjectCounts(t.questions),
    questionCount: (t.questions || []).length,
    fileName: t.fileName || '',
    createdAt: t.createdAt,
    ...(admin ? { questions: t.questions || [] } : {}),
  })));
});
app.post('/api/chsb-tests/parse', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Fayl yuklanmadi' });
  const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  const subjects = String(req.body?.subjects || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const list = subjects.length ? subjects : CHSB_COMBINED_SUBJECTS;
  try {
    const text = await extractFileText(req.file.path, originalName);
    const { questions, source } = await parseQuestionsFromText({ text, subjects: list });
    res.json({ questions, source, fileName: originalName });
  } catch (err) {
    res.status(400).json({ error: err.message });
  } finally {
    try { fs.unlinkSync(req.file.path); } catch { /* fayl allaqachon o'chirilgan */ }
  }
});
app.post('/api/chsb-tests', (req, res) => {
  const db = getDB();
  const { title, group, subjects, questions, fileName } = req.body || {};
  if (!title || !String(title).trim()) return res.status(400).json({ error: 'Test nomini kiriting' });
  const list = (Array.isArray(questions) ? questions : []).map((q) => normalizeQuestion(q, subjects || CHSB_COMBINED_SUBJECTS)).filter(Boolean);
  if (!list.length) return res.status(400).json({ error: 'Savollar bo\'sh. Avval faylni yuklab, savollarni ajratib oling.' });
  // Har bir savolga ID beramiz; to'g'ri javob faqat serverda saqlanadi
  const clean = list.map((q, i) => ({
    id: 'q' + (i + 1) + '_' + Math.random().toString(36).slice(2, 6),
    subject: q.subject,
    question: q.question,
    options: q.options || [],
    answer: q.answer,
  }));
  const subjSet = [...new Set(clean.map((q) => q.subject).filter(Boolean))];
  const t = {
    id: uid('chsb'),
    title: String(title).trim(),
    group: group || 'all',
    subjects: subjSet,
    fileName: fileName || '',
    questions: clean,
    createdAt: new Date().toISOString(),
  };
  db.chsbTests.push(t);
  save();
  res.json({ id: t.id, title: t.title, group: t.group, subjects: t.subjects, subjectCounts: chsbSubjectCounts(clean), questionCount: clean.length, createdAt: t.createdAt });
});
app.delete('/api/chsb-tests/:id', (req, res) => {
  const db = getDB();
  db.chsbTests = (db.chsbTests || []).filter((t) => t.id !== req.params.id);
  db.chsbAttempts = (db.chsbAttempts || []).filter((a) => a.testId !== req.params.id);
  save();
  res.json({ ok: true });
});
app.get('/api/chsb-tests/results', (req, res) => {
  const db = getDB();
  const { studentId, testId, admin } = req.query;
  let list = [...(db.chsbAttempts || [])];
  if (studentId) list = list.filter((a) => a.studentId === studentId);
  if (testId) list = list.filter((a) => a.testId === testId);
  list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  res.json(list.map((a) => {
    const s = findStudent(db, a.studentId);
    return {
      id: a.id,
      testId: a.testId,
      testTitle: a.testTitle,
      studentId: a.studentId,
      studentName: s ? `${s.firstName} ${s.lastName}` : "O'quvchi",
      group: s?.group || a.group || '',
      total: a.total,
      correct: a.correct,
      wrong: a.total - a.correct,
      percent: a.percent,
      bySubject: a.bySubject,
      createdAt: a.createdAt,
      details: admin ? a.details : undefined,
    };
  }));
});
app.get('/api/chsb-tests/:id/take', (req, res) => {
  const db = getDB();
  const t = (db.chsbTests || []).find((x) => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: 'Test topilmadi' });
  const { studentId } = req.query;
  if (studentId) {
    const s = findStudent(db, studentId);
    if (!s) return res.status(404).json({ error: "O'quvchi topilmadi" });
    if (t.group && t.group !== 'all' && t.group !== s.group) return res.status(403).json({ error: "Bu test sizning guruhingiz uchun emas" });
  }
  // To'g'ri javoblar o'quvchiga yuborilmaydi
  res.json({
    id: t.id,
    title: t.title,
    subjects: t.subjects || [],
    questions: (t.questions || []).map((q) => ({ id: q.id, subject: q.subject, question: q.question, options: q.options || [] })),
  });
});
app.post('/api/chsb-tests/:id/submit', (req, res) => {
  const db = getDB();
  const t = (db.chsbTests || []).find((x) => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: 'Test topilmadi' });
  const { studentId, answers } = req.body || {};
  const s = findStudent(db, studentId);
  if (!s) return res.status(404).json({ error: "O'quvchi topilmadi" });
  if (t.group && t.group !== 'all' && t.group !== s.group) return res.status(403).json({ error: "Bu test sizning guruhingiz uchun emas" });

  // Javoblar massiv (savol tartibida) yoki {questionId: javob} bo'lishi mumkin
  const answerMap = {};
  if (Array.isArray(answers)) {
    (t.questions || []).forEach((q, i) => { answerMap[q.id] = answers[i] ?? ''; });
    for (const a of answers) if (a && typeof a === 'object' && a.questionId) answerMap[a.questionId] = a.answer ?? '';
  } else if (answers && typeof answers === 'object') {
    Object.assign(answerMap, answers);
  }

  const bySubject = {};
  const details = [];
  let correct = 0;
  (t.questions || []).forEach((q) => {
    const studentAnswer = String(answerMap[q.id] ?? '').trim();
    const isCorrect = sameAnswer(studentAnswer, q.answer);
    if (isCorrect) correct++;
    const subj = q.subject || 'Boshqa';
    bySubject[subj] ??= { total: 0, correct: 0, wrong: 0, percent: 0 };
    bySubject[subj].total++;
    if (isCorrect) bySubject[subj].correct++;
    else bySubject[subj].wrong++;
    details.push({
      questionId: q.id,
      subject: subj,
      question: q.question,
      options: q.options || [],
      studentAnswer,
      correctAnswer: q.answer,
      correct: isCorrect,
    });
  });
  for (const v of Object.values(bySubject)) {
    v.percent = v.total ? Math.round((v.correct / v.total) * 100) : 0;
  }
  const total = (t.questions || []).length;
  const percent = total ? Math.round((correct / total) * 100) : 0;
  const attempt = {
    id: uid('cha'),
    testId: t.id,
    testTitle: t.title,
    studentId: s.id,
    group: s.group,
    total,
    correct,
    percent,
    bySubject,
    details,
    answers: answerMap,
    createdAt: new Date().toISOString(),
  };
  db.chsbAttempts.push(attempt);
  save();
  res.json({ id: attempt.id, testId: t.id, testTitle: t.title, total, correct, wrong: total - correct, percent, bySubject, details, createdAt: attempt.createdAt });
});

/* ---------------- Admin: settings ---------------- */
app.get('/api/settings', (_req, res) => {
  const { adminPassword, ...rest } = getDB().settings;
  res.json(rest);
});
app.post('/api/settings/login-media', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Fayl yuklanmadi' });
  res.json({ url: '/uploads/' + req.file.filename });
});
app.put('/api/settings', (req, res) => {
  const db = getDB();
  const { quarterEnd, coinsForHomework, adminPassword, telegramToken, telegramGroups, loginVideo } = req.body || {};
  if (quarterEnd) db.settings.quarterEnd = quarterEnd;
  if (coinsForHomework !== undefined) db.settings.coinsForHomework = Number(coinsForHomework) || 10;
  if (adminPassword) db.settings.adminPassword = adminPassword;
  if (telegramToken !== undefined) db.settings.telegramToken = String(telegramToken || '').trim();
  if (loginVideo !== undefined) db.settings.loginVideo = String(loginVideo || '').trim();
  if (telegramGroups && typeof telegramGroups === 'object') {
    const clean = {};
    for (const [g, id] of Object.entries(telegramGroups)) {
      if (String(id || '').trim()) clean[g] = String(id).trim();
    }
    db.settings.telegramGroups = clean;
  }
  save();
  const { adminPassword: _p, ...rest } = db.settings;
  res.json(rest);
});

// Har kuni 16:00 (Toshkent) dan keyin barcha guruhlar uchun davomat hisobotini Telegramga yuboradi
if (!process.env.NO_ATTENDANCE_REPORT) {
  setInterval(() => {
    sendDailyAttendanceReports().catch((err) => console.error('Davomat hisoboti xatosi:', err.message));
    try { cleanupOldAttendance(getDB()); } catch (err) { console.error('Davomat tozalash xatosi:', err.message); }
  }, 60 * 1000);
}

/* ---------------- Production static ---------------- */
const DIST = path.join(ROOT, 'dist');
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST));
  app.get(/^\/(?!api|uploads).*/, (_req, res) => res.sendFile(path.join(DIST, 'index.html')));
}

const PORT = Number(process.env.PORT) || 3001;
await initDB();
applyRoyxat(getDB());
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server: http://127.0.0.1:${PORT}`);
});
