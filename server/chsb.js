import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import mammoth from 'mammoth';
import { GoogleGenAI } from '@google/genai';

const require = createRequire(import.meta.url);
// xlsx CJS paket: Node ESM da require orqali ishonchli yuklanadi
const XLSX = require('xlsx');

// CHSB birlashgan fanlar (bitta ramkada)
export const CHSB_COMBINED_SUBJECTS = ['Algebra', 'Geometriya', 'Ingliz tili', 'Fizika'];

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

export function sameAnswer(a, b) {
  const x = norm(a).replace(/[.,;:!?]+$/g, '');
  const y = norm(b).replace(/[.,;:!?]+$/g, '');
  if (!x || !y) return false;
  if (x === y) return true;
  const nx = Number(x.replace(',', '.'));
  const ny = Number(y.replace(',', '.'));
  if (x !== '' && y !== '' && Number.isFinite(nx) && Number.isFinite(ny)) return nx === ny;
  return false;
}

/* ---------------- Fayldan matn olish ---------------- */
export async function extractFileText(filePath, originalName = '') {
  const ext = path.extname(originalName || filePath).toLowerCase();
  if (['.txt', '.md', '.csv'].includes(ext)) {
    return fs.readFileSync(filePath, 'utf8');
  }
  if (ext === '.docx') {
    const res = await mammoth.extractRawText({ path: filePath });
    return res.value || '';
  }
  if (['.xlsx', '.xls'].includes(ext)) {
    const wb = XLSX.readFile(filePath);
    const parts = [];
    for (const name of wb.SheetNames) {
      const csv = XLSX.utils.sheet_to_csv(wb.Sheets[name]);
      if (csv.trim()) parts.push(csv);
    }
    return parts.join('\n');
  }
  if (ext === '.doc') {
    throw new Error("Eski .doc fayl o'qilmaydi. Word da .docx qilib saqlab, qayta yuklang.");
  }
  if (ext === '.pdf') {
    throw new Error("PDF fayl hozircha qo'llanmaydi. Word (.docx) yoki Excel (.xlsx) qilib yuklang.");
  }
  throw new Error("Fayl turi qo'llanmaydi. Word (.docx), Excel (.xlsx, .xls), .csv yoki .txt yuklang.");
}

/* ---------------- AI orqali savollarni ajratish ---------------- */
function cleanOptions(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((x) => String(x ?? '').replace(/^\s*[A-DА-Гa-dа-г]\s*[).:\-]\s*/i, '').trim())
    .filter(Boolean)
    .slice(0, 6);
}

function normalizeQuestion(raw, subjects) {
  if (!raw || typeof raw !== 'object') return null;
  const question = String(raw.question || raw.savol || '').trim();
  let options = cleanOptions(raw.options || raw.variants);
  let answer = String(raw.answer ?? raw.correct ?? raw["to'g'ri javob"] ?? '').trim();
  if (!question || !answer) return null;

  // Javob harf bilan berilgan bo'lsa (A, B, C, D) variantga aylantiramiz
  const letter = answer.match(/^[A-DА-Гa-dа-г]$/);
  if (options.length && letter) {
    const idx = 'ABCD'.indexOf(answer.toUpperCase());
    if (idx >= 0 && idx < options.length) answer = options[idx];
  }
  const matched = options.find((o) => sameAnswer(o, answer));
  if (matched === undefined && options.length) {
    // Javob variantlar orasida yo'q bo'lsa, variantga qo'shamiz
    options = [...options, answer];
  } else if (matched !== undefined) {
    answer = matched;
  }
  let subject = String(raw.subject || raw.fan || '').trim();
  if (!subject) subject = subjects[0] || 'Boshqa';
  // Fan nomini ro'yxatdagiga moslashtiramiz
  const known = [...subjects, ...CHSB_COMBINED_SUBJECTS];
  const hit = known.find((s) => norm(s) === norm(subject) || norm(subject).includes(norm(s)) || norm(s).includes(norm(subject)));
  if (hit) subject = hit;

  return { subject, question, options, answer };
}

/* Oddiy (AI kaliti bo'lmaganda) ajratuvchi: "1. Savol ... A) ... B) ... Javob: ..." */
function localParse(text, subjects) {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const blocks = [];
  let cur = null;
  let currentSubject = subjects[0] || 'Boshqa';
  const flush = () => { if (cur && cur.lines.length) blocks.push({ subject: cur.subject, lines: cur.lines }); cur = null; };
  const known = [...subjects, ...CHSB_COMBINED_SUBJECTS];

  for (const line of lines) {
    if (!line) { flush(); continue; }
    const plain = line.replace(/^#+\s*/, '').replace(/:\s*$/, '').trim();
    const subjHit = known.find((s) => norm(plain) === norm(s));
    if (subjHit && plain.length <= 30) { flush(); currentSubject = subjHit; continue; }
    const isStart = /^(\d+)\s*[).:\-]\s+/.test(line) || /^[-•*]\s+/.test(line);
    if (isStart) {
      flush();
      cur = { subject: currentSubject, lines: [line.replace(/^(\d+)\s*[).:\-]\s+|^[-•*]\s+/, '')] };
    } else if (cur) {
      cur.lines.push(line);
    } else {
      // Sarlavha yoki izoh qatorlari
    }
  }
  flush();

  const questions = [];
  for (const b of blocks) {
    const opts = [];
    let answer = '';
    const qLines = [];
    for (const line of b.lines) {
      const ansM = line.match(/^(?:to'?g'?ri\s+javob|javob|answer|correct(?:\s+answer)?)\s*[:\-–—]\s*(.+)$/i);
      if (ansM) { answer = ansM[1].trim(); continue; }
      const optM = line.match(/^[A-DА-Гa-dа-г]\s*[).:\-]\s*(.+)$/);
      if (optM) { opts.push(optM[1].trim()); continue; }
      if (!answer) qLines.push(line);
    }
    // "Savol | javob" ko'rinishi
    if (!answer && qLines.length === 1 && qLines[0].includes('|')) {
      const [q, a] = qLines[0].split('|');
      const item = normalizeQuestion({ question: q, options: [], answer: a, subject: b.subject }, subjects);
      if (item) questions.push(item);
      continue;
    }
    if (!answer && qLines.length === 1 && qLines[0].includes(';')) {
      const [q, a] = qLines[0].split(';');
      const item = normalizeQuestion({ question: q, options: [], answer: a, subject: b.subject }, subjects);
      if (item) questions.push(item);
      continue;
    }
    const item = normalizeQuestion({ question: qLines.join(' '), options: opts, answer, subject: b.subject }, subjects);
    if (item) questions.push(item);
  }
  return questions;
}

export async function parseQuestionsFromText({ text, subjects }) {
  const clean = String(text || '').replace(/\u0000/g, '').trim();
  if (!clean) throw new Error("Faylda matn topilmadi.");
  const clipped = clean.slice(0, 30000);
  const key = process.env.GEMINI_API_KEY;
  const subjLine = subjects.join(', ');

  if (key) {
    try {
      const ai = new GoogleGenAI({ apiKey: key });
      const prompt = `Sen maktab testlarini tayyorlaydigan yordamchisan. Quyidagi matndan (Word yoki Excel fayldan olingan) barcha test savollarini ajratib ol.
Har bir savol uchun: savol matni, variantlar (agar mavjud bo'lsa), to'g'ri javob va fan nomi kerak.
Faylda savol boshida, to'g'ri javob esa oxirida bo'lishi mumkin (masalan "Javob: ..." yoki fayl oxirida javoblar ro'yxati savol raqamiga bog'lab). Shuni ham to'g'ri o'qi.
Fanlar ro'yxati: ${subjLine}. Savol qaysi fanga tegishli ekanini shu ro'yxatdagi nom bilan yoz. Aniqlab bo'lmasa bo'sh qoldir.
Savol matnini, variantlarni va javobni o'zgartirmasdan, o'zbek tilida qanday bo'lsa shundayligicha yoz.
Ochiq (variantlarsiz) savollar ham bo'lishi mumkin — options bo'sh massiv [] bo'ladi, answer esa to'g'ri javob matni bo'ladi.

Matn:
"""
${clipped}
"""

Javobni FAQAT JSON massiv ko'rinishida qaytar:
[{"subject":"Algebra","question":"savol matni","options":["variant 1","variant 2","variant 3","variant 4"],"answer":"to'g'ri javob matni"}]`;

      const res = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });
      const out = res.text || '';
      const start = out.indexOf('[');
      const end = out.lastIndexOf(']');
      if (start >= 0 && end > start) {
        const arr = JSON.parse(out.slice(start, end + 1));
        const questions = arr.map((q) => normalizeQuestion(q, subjects)).filter(Boolean);
        if (questions.length) return { questions, source: 'gemini' };
      }
    } catch (err) {
      console.error('CHSB AI xatosi:', err.message);
    }
  }

  const questions = localParse(clean, subjects);
  if (!questions.length) {
    throw new Error("Savollar topilmadi. Faylda har bir savol raqamlangan va to'g'ri javob ko'rsatilgan bo'lishi kerak.");
  }
  return { questions, source: 'local' };
}

export { normalizeQuestion };
