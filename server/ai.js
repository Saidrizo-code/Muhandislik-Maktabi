import { GoogleGenAI } from '@google/genai';

function localCheck(homework, answer) {
  const norm = (s) =>
    (s || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2);
  const hwWords = [...new Set(norm(homework))];
  const ansWords = new Set(norm(answer));
  const matched = hwWords.filter((w) => ansWords.has(w)).length;
  const ratio = hwWords.length ? matched / hwWords.length : 0;
  const ok = answer.trim().length >= 20 && ratio >= 0.25;
  const mistakes = [];
  if (answer.trim().length < 20) mistakes.push("Javob juda qisqa. Vazifa shartini to'liq yozing.");
  if (ratio < 0.25) mistakes.push("Javobda uy ishi mavzusiga oid asosiy so'zlar kam.");
  if (!ok && mistakes.length === 0) mistakes.push("Javobni to'liqroq yozing.");
  return {
    score: Math.min(100, Math.round(ratio * 100 + (answer.trim().length >= 20 ? 20 : 0))),
    correct: ok,
    mistakes,
    feedback: ok
      ? "Yaxshi. Javob uy ishi shartiga mos. (Gemini kaliti sozlanmagan, oddiy tekshiruv ishlatildi.)"
      : "Javobda kamchiliklar bor. Xatolarni tuzating va qayta yuboring. (Gemini kaliti sozlanmagan, oddiy tekshiruv ishlatildi.)",
    source: 'local',
  };
}

export async function checkHomeworkWithAI({ subject, title, description, answer }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return localCheck(`${title}\n${description}`, answer);

  try {
    const ai = new GoogleGenAI({ apiKey: key });
    const prompt = `Sen maktab ustozisan. Quyida ustoz bergan uy ishi va o'quvchi javobi bor.
Ularni solishtir. O'quvchi javobida xatolarni top va o'zbek tilida qisqa, tushunarli izoh ber.

Fan: ${subject}
Uy ishi nomi: ${title}
Uy ishi sharti (ustoz yozgan):
${description}

O'quvchi javobi:
${answer}

Javobni faqat JSON ko'rinishida qaytar:
{"score": 0-100 son, "correct": true/false, "mistakes": ["xato 1", "xato 2"], "feedback": "o'quvchiga umumiy izoh"}`;

    const res = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: { responseMimeType: 'application/json' },
    });
    const text = res.text || '';
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    const parsed = JSON.parse(text.slice(start, end + 1));
    return {
      score: Number(parsed.score) || 0,
      correct: Boolean(parsed.correct),
      mistakes: Array.isArray(parsed.mistakes) ? parsed.mistakes.map(String) : [],
      feedback: String(parsed.feedback || ''),
      source: 'gemini',
    };
  } catch (err) {
    console.error('Gemini xatosi:', err.message);
    const fallback = localCheck(`${title}\n${description}`, answer);
    fallback.feedback += ' (Gemini bilan bog\'lanishda xato: ' + err.message.slice(0, 120) + ')';
    return fallback;
  }
}
