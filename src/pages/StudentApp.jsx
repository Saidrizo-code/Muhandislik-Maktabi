import { useCallback, useEffect, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Certificate from '../components/Certificate.jsx';
import FaceCapture from '../components/FaceCapture.jsx';
import PhotoCapture from '../components/PhotoCapture.jsx';
import { StudentNotifications } from '../components/Notifications.jsx';
import { api } from '../lib/api.js';

const STATE_LABEL = {
  pending: { text: 'Yuklanmagan', cls: 'warn' },
  ai_checked: { text: 'AI tekshirdi — ustoz kutilmoqda', cls: 'info' },
  accepted: { text: 'Qabul qilindi', cls: 'ok' },
  not_done: { text: 'Bajarilmadi', cls: 'bad' },
  manual: { text: "O'qituvchi baholaydi", cls: 'info' },
};

const QUARTERS = [1, 2, 3, 4];

function StateBadge({ state }) {
  const s = STATE_LABEL[state] || STATE_LABEL.pending;
  return <span className={`badge ${s.cls}`}>{s.text}</span>;
}

/* ---------------- Bosh sahifa ---------------- */
function Home({ user }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/students/${user.id}/overview`).then(setData).catch((e) => setError(e.message));
  }, [user.id]);

  if (error) return <div className="alert error">{error}</div>;
  if (!data) return <div className="page-title">Yuklanmoqda...</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Salom, {data.student.firstName}! 👋</h1>
          <p className="muted">Bugungi holatingizning qisqacha ko'rinishi.</p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-card red">
          <div className="stat-icon">⏰</div>
          <div className="stat-value">{data.missedDays}</div>
          <div className="stat-label">Darsga kechikkan / qoldirgan kunlar</div>
        </div>
        <div className="stat-card blue">
          <div className="stat-icon">📅</div>
          <div className="stat-value">{data.remainingDays}</div>
          <div className="stat-label">Chorak tugashiga qolgan kun</div>
          <div className="stat-note">Chorak oxiri: {data.quarterEnd}</div>
        </div>
        <div className="stat-card gold">
          <div className="stat-icon">🪙</div>
          <div className="stat-value">{data.coins}</div>
          <div className="stat-label">Tangalar</div>
          <div className="stat-note">{data.place}-o'rin</div>
        </div>
        <div className="stat-card green">
          <div className="stat-icon">📚</div>
          <div className="stat-value">{data.pendingHomework}</div>
          <div className="stat-label">Yuklanmagan uy ishi</div>
        </div>
      </div>

      <div className="card">
        <h2>Choraklik baholar</h2>
        <div className="grades-grid">
          {QUARTERS.map((q) => {
            const g = data.grades?.[q] ?? data.grades?.[String(q)];
            return (
              <div key={q} className="grade-card">
                <div className="grade-q">{q}-chorak</div>
                <div className={`grade-v g${g || 0}`}>{g ?? '—'}</div>
              </div>
            );
          })}
        </div>
        <p className="muted small">Baholar admin tomonidan kiritiladi.{data.classTeacher ? ` Sinf rahbari: ${data.classTeacher}.` : ''}</p>
      </div>

      <div className="card">
        <h2>Tezkor bo'limlar</h2>
        <div className="quick-grid">
          <NavLink to="/student/contest" className="quick">⚡<span>Bellashuv</span></NavLink>
          <NavLink to="/student/mock" className="quick">📝<span>Mocklar</span></NavLink>
          <NavLink to="/student/bsb" className="quick">📘<span>BSB tayyorgarlik</span></NavLink>
          <NavLink to="/student/chsb" className="quick">📗<span>CHSB tayyorgarlik</span></NavLink>
          <NavLink to="/student/homework" className="quick">🏠<span>Uyga vazifalar</span></NavLink>
          <NavLink to="/student/activity" className="quick">🏆<span>Faollar jadvali</span></NavLink>
          <NavLink to="/student/certificate" className="quick">🎖️<span>Sertifikat</span></NavLink>
        </div>
      </div>
    </>
  );
}

/* ---------------- Mocklar ---------------- */
function MockPage({ user }) {
  const [mocks, setMocks] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/mocks').then(setMocks).catch((e) => setError(e.message));
  }, []);
  const list = mocks.filter((m) => m.group === 'all' || m.group === user.group).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mock testlar</h1>
          <p className="muted">Guruhingizga tegishli mock imtihonlar ro'yxati.</p>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      {list.length === 0 && <div className="empty">Hozircha mock yo'q.</div>}
      <div className="item-list">
        {list.map((m) => (
          <div className="card item" key={m.id}>
            <div className="item-main">
              <div className="item-title">{m.title}</div>
              <div className="tags">
                {m.subject && <span className="tag blue">{m.subject}</span>}
                {m.date && <span className="tag">📅 {m.date}</span>}
                <span className="tag">{m.group === 'all' ? 'Barcha guruhlar' : m.group}</span>
              </div>
              {m.description && <p className="item-desc">{m.description}</p>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------------- CHSB testlar ---------------- */
function ChsbTests({ user }) {
  const [tests, setTests] = useState([]);
  const [results, setResults] = useState([]);
  const [active, setActive] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api(`/chsb-tests?group=${encodeURIComponent(user.group || '')}`).then(setTests).catch((e) => setError(e.message));
    api(`/chsb-tests/results?studentId=${user.id}`).then(setResults).catch(() => {});
  }, [user.group, user.id]);
  useEffect(load, [load]);

  const start = async (id) => {
    setError('');
    setResult(null);
    setBusy(true);
    try {
      const res = await api(`/chsb-tests/${id}/take?studentId=${user.id}`);
      setActive(res);
      setAnswers({});
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!active) return;
    const blank = active.questions.filter((q) => !String(answers[q.id] ?? '').trim()).length;
    if (blank && !confirm(`${blank} ta savolga javob berilmagan. Baribir yakunlaysizmi?`)) return;
    setError('');
    setBusy(true);
    try {
      const res = await api(`/chsb-tests/${active.id}/submit`, {
        method: 'POST',
        body: { studentId: user.id, answers },
      });
      setResult(res);
      setActive(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div className="card">
        <div className="page-head" style={{ marginBottom: 10 }}>
          <div>
            <h2>{result.testTitle} — natija</h2>
            <p className="muted small">To'g'ri javoblar: {result.correct} / {result.total} • Xatolar: {result.wrong}</p>
          </div>
          <div className="chsb-score">{result.percent}%</div>
        </div>
        <table className="table">
          <thead><tr><th>Fan</th><th>Savollar</th><th>To'g'ri</th><th>Xato</th><th>Foiz</th></tr></thead>
          <tbody>
            {Object.entries(result.bySubject).map(([subj, v]) => (
              <tr key={subj}>
                <td><b>{subj}</b></td>
                <td>{v.total}</td>
                <td>{v.correct}</td>
                <td className={v.wrong ? 'zero-text' : ''}>{v.wrong}</td>
                <td><b>{v.percent}%</b></td>
              </tr>
            ))}
          </tbody>
        </table>
        {result.details.filter((d) => !d.correct).length > 0 && (
          <>
            <h2 style={{ marginTop: 18 }}>Xato qilingan savollar</h2>
            <div className="item-list">
              {result.details.filter((d) => !d.correct).map((d, i) => (
                <div className="quiz-q" key={d.questionId || i}>
                  <div className="quiz-title">{d.question}</div>
                  <div className="tags"><span className="tag blue">{d.subject}</span></div>
                  <div className="chsb-answer bad">Sizning javobingiz: {d.studentAnswer || '—'}</div>
                  <div className="chsb-answer ok">To'g'ri javob: {d.correctAnswer}</div>
                </div>
              ))}
            </div>
          </>
        )}
        <div style={{ marginTop: 14 }}>
          <button className="btn primary" onClick={() => setResult(null)}>Yopish</button>
        </div>
      </div>
    );
  }

  if (active) {
    return (
      <div className="card">
        <h2>{active.title}</h2>
        {error && <div className="alert error">{error}</div>}
        <form className="form" onSubmit={submit}>
          {active.questions.map((q, qi) => (
            <div className="quiz-q" key={q.id || qi}>
              <div className="quiz-title">{qi + 1}. {q.question}</div>
              <div className="tags" style={{ marginBottom: 8 }}><span className="tag blue">{q.subject}</span></div>
              {q.options && q.options.length > 0 ? (
                <div className="quiz-options">
                  {q.options.map((opt, oi) => (
                    <label key={oi} className={'quiz-opt' + (answers[q.id] === opt ? ' active' : '')}>
                      <input
                        type="radio"
                        name={'chsb' + qi}
                        checked={answers[q.id] === opt}
                        onChange={() => setAnswers({ ...answers, [q.id]: opt })}
                      />
                      {opt}
                    </label>
                  ))}
                </div>
              ) : (
                <input
                  value={answers[q.id] || ''}
                  onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                  placeholder="Javobingizni yozing"
                />
              )}
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" disabled={busy}>{busy ? 'Tekshirilmoqda...' : 'Yakunlash va tekshirish'}</button>
            <button type="button" className="btn" onClick={() => { setActive(null); setAnswers({}); }}>Bekor qilish</button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="card">
      <h2>CHSB testlar</h2>
      {error && <div className="alert error">{error}</div>}
      {tests.length === 0 ? (
        <div className="empty">Hozircha CHSB test yo'q.</div>
      ) : (
        <div className="item-list">
          {tests.map((t) => (
            <div className="card item" key={t.id}>
              <div className="item-head">
                <div>
                  <div className="item-title">{t.title}</div>
                  <div className="tags">
                    {t.subjects.map((s) => <span className="tag blue" key={s}>{s}: {t.subjectCounts[s] || 0}</span>)}
                    <span className="tag">Jami: {t.questionCount} savol</span>
                  </div>
                </div>
                <button className="btn primary small" disabled={busy} onClick={() => start(t.id)}>Testni boshlash</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {results.length > 0 && (
        <>
          <h2 style={{ marginTop: 18 }}>CHSB test natijalarim</h2>
          <table className="table">
            <thead><tr><th>Sana</th><th>Test</th><th>Foiz</th><th>To'g'ri / Xato</th><th>Fanlar bo'yicha xato</th></tr></thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.id}>
                  <td>{(r.createdAt || '').slice(0, 10)}</td>
                  <td>{r.testTitle}</td>
                  <td><b>{r.percent}%</b></td>
                  <td>{r.correct} / {r.wrong}</td>
                  <td>{Object.entries(r.bySubject || {}).map(([s, v]) => `${s}: ${v.wrong}`).join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

/* ---------------- BSB / CHSB ---------------- */
function PrepPage({ type, user }) {
  const [prep, setPrep] = useState({ bsb: [], chsb: [] });
  const [results, setResults] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/prep').then(setPrep).catch((e) => setError(e.message));
    if (user) api(`/${type}-results?studentId=${user.id}`).then(setResults).catch(() => {});
  }, [type, user]);
  const label = type === 'bsb' ? 'BSB' : 'CHSB';
  const title = type === 'bsb' ? 'BSB savollari' : 'CHSB testlari';
  const items = type === 'bsb' ? prep.bsb || [] : [];
  const totalBalls = results.reduce((sum, r) => sum + r.score, 0);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="muted">{type === 'bsb' ? 'BSB uchun savollar.' : 'CHSB uchun testlar.'}</p>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      {type === 'chsb' && user && <ChsbTests user={user} />}
      {user && (
        <div className="card">
          <h2>{label} natijalarim</h2>
          <p className="muted small">Har 1 ball = 1 tanga. Umumiy: <b>{totalBalls} ball = 🪙 {totalBalls}</b></p>
          {results.length === 0 ? (
            <div className="empty">Hozircha {label} natijasi yo'q.</div>
          ) : (
            <table className="table">
              <thead><tr><th>Fan</th><th>Sana</th><th>Ball</th><th>Tanga</th></tr></thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.id}>
                    <td>{r.subject}</td>
                    <td>{r.date}</td>
                    <td className={r.score === 0 ? 'zero-text' : ''}><b>{r.score}</b></td>
                    <td><span className={r.score > 0 ? 'coin-pill' : 'coin-pill zero'}>🪙 {r.score}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {type === 'bsb' && items.length === 0 && <div className="empty">Hozircha savol yo'q.</div>}
      <div className="item-list">
        {items.map((it) => (
          <div className="card item" key={it.id}>
            <div className="item-main">
              <div className="item-title">{it.title}</div>
              {it.subject && <div className="tags"><span className="tag blue">{it.subject}</span></div>}
              {it.content && <pre className="pre">{it.content}</pre>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------------- Uyga vazifalar ---------------- */
function SubmitForm({ homework, onDone }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() && !file && !photo) return setError('Javob yozing, rasmga tushing yoki fayl tanlang');
    setError('');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('studentId', homework.studentId);
      fd.append('text', text);
      if (file) fd.append('file', file);
      if (photo) fd.append('photo', photo);
      const res = await api(`/homework/${homework.id}/submit`, { method: 'POST', body: fd });
      onDone(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form submit-box" onSubmit={submit}>
      <label>
        Javobingiz
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Uy ishi javobini yozing..." />
      </label>
      <label>
        Yoki fayl yuklang (txt, pdf...)
        <input type="file" onChange={(e) => setFile(e.target.files[0] || null)} />
      </label>
      <div>
        <div className="muted small" style={{ marginBottom: 6 }}>Yoki rasmga tushing / rasm yuklang</div>
        <PhotoCapture onPhoto={setPhoto} label="Kameradan rasm olish" />
      </div>
      {error && <div className="alert error">{error}</div>}
      <button className="btn primary" disabled={busy}>{busy ? 'AI tekshirmoqda...' : 'Yuborish va AI tekshiruvi'}</button>
    </form>
  );
}

function HomeworkPage({ user }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);

  const load = useCallback(() => {
    api(`/students/${user.id}/homework`).then(setList).catch((e) => setError(e.message));
  }, [user.id]);
  useEffect(load, [load]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Uyga vazifalar</h1>
          <p className="muted">Uy ishini yozing yoki fayl yuklang. Gemini AI javobni ustoz qo'ygan uy ishi bilan solishtiradi va xatolarni aytadi.</p>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      {!list && <div className="muted">Yuklanmoqda...</div>}
      {list && list.length === 0 && <div className="empty">Guruhingiz uchun hali uy ishi qo'yilmagan.</div>}
      <div className="item-list">
        {list?.map((hw) => {
          const sub = hw.submission;
          const manual = hw.uploadRequired === false;
          const canSubmit = !manual && hw.state !== 'accepted';
          return (
            <div className="card item" key={hw.id}>
              <div className="item-head">
                <div>
                  <div className="item-title">{hw.title}</div>
                  <div className="tags">
                    {hw.subject && <span className="tag blue">{hw.subject}</span>}
                    <span className="tag">Ustoz: {hw.teacherName || '—'}</span>
                    {hw.deadline && <span className={'tag ' + (hw.pastDeadline && hw.state === 'pending' ? 'red' : '')}>Muddat: {hw.deadline}</span>}
                  </div>
                </div>
                <StateBadge state={hw.state} />
              </div>
              <p className="item-desc pre-line">{hw.description}</p>

              {manual && !sub && (
                <div className="muted small">Bu uy ishi yuklanmaydi. O'qituvchi o'zi baholaydi.</div>
              )}

              {sub && (
                <div className="ai-box">
                  {sub.aiResult && (
                    <>
                      <div className="ai-head">
                        <span className="ai-title">🤖 Gemini AI xulosasi</span>
                        <span className={`score ${sub.aiResult.correct ? 'ok' : 'bad'}`}>{sub.aiResult.score} ball</span>
                      </div>
                      <p>{sub.aiResult.feedback}</p>
                      {sub.aiResult.mistakes?.length > 0 && (
                        <>
                          <div className="ai-sub">Xatolar:</div>
                          <ul className="mistakes">
                            {sub.aiResult.mistakes.map((m, i) => <li key={i}>{m}</li>)}
                          </ul>
                        </>
                      )}
                    </>
                  )}
                  {sub.teacherComment && <div className="teacher-comment">Ustoz izohi: {sub.teacherComment}</div>}
                  {sub.teacherCheckedAt && (
                    <div className={`coin-result ${sub.coins > 0 ? 'ok' : 'zero'}`}>
                      Ustoz tangasi: {sub.coins > 0 ? `+${sub.coins} 🪙` : '0 🪙'}
                    </div>
                  )}
                  {!manual && (
                    <div className="muted small">
                      Yuborilgan: {new Date(sub.submittedAt).toLocaleString('uz-UZ')}
                      {sub.fileName ? ` • Fayl: ${sub.fileName}` : ''}
                    </div>
                  )}
                </div>
              )}

              {canSubmit && (
                <>
                  <button className="btn ghost" onClick={() => setOpenId(openId === hw.id ? null : hw.id)}>
                    {openId === hw.id ? 'Yopish' : sub ? 'Qayta yuborish' : 'Javob yuborish'}
                  </button>
                  {openId === hw.id && (
                    <SubmitForm
                      homework={{ ...hw, studentId: user.id }}
                      onDone={() => {
                        setOpenId(null);
                        load();
                      }}
                    />
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ---------------- Bellashuv ---------------- */
function ContestPage({ user }) {
  const [status, setStatus] = useState(null);
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api(`/contest/status?studentId=${user.id}`).then(setStatus).catch((e) => setError(e.message));
  }, [user.id]);
  useEffect(load, [load]);

  const register = async () => {
    setError('');
    setMsg('');
    setBusy(true);
    try {
      const res = await api('/contest/register', { method: 'POST', body: { studentId: user.id } });
      setQuiz(res.attempt.questions);
      setAnswers({});
      setResult(null);
      load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!quiz) return;
    if (Object.keys(answers).length < quiz.length) return setError('Barcha savollarga javob bering');
    setError('');
    setBusy(true);
    try {
      const res = await api('/contest/submit', {
        method: 'POST',
        body: { studentId: user.id, answers: quiz.map((_, i) => answers[i]) },
      });
      setResult(res);
      setQuiz(null);
      setMsg(res.message);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>⚡ Bellashuv</h1>
          <p className="muted">Har kuni soat 18:00 da ro'yxat ochiladi va 10 daqiqa davom etadi (18:00–18:10). BSB, CHSB va mock materiallaridan sinfingizga mos 10 ta savol beriladi. 1-o'rin — 30, 2-o'rin — 20, 3-o'rin — 10 tanga. Qolganlar to'g'ri javoblari sonicha tanga oladi. Reyting har hafta yangilanadi.</p>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      {msg && <div className="alert ok">{msg}</div>}
      {!status ? (
        <div className="muted">Yuklanmoqda...</div>
      ) : (
        <>
          <div className="card">
            <div className="item-head">
              <div>
                <h2 style={{ marginBottom: 4 }}>Bugungi bellashuv — {status.date}</h2>
                <div className="tags">
                  <span className="tag">🕒 Hozir: {status.time}</span>
                  <span className="tag blue">Ro'yxat: {status.opensAt}–{status.closesAt}</span>
                  <span className="tag">Hafta: {status.weekKey}</span>
                </div>
              </div>
              <span className={`badge ${status.open ? 'ok' : 'warn'}`}>{status.open ? 'Ro\'yxat ochiq' : 'Ro\'yxat yopiq'}</span>
            </div>
            <div style={{ marginTop: 14 }}>
              {status.submitted ? (
                <div className="alert ok">
                  Siz bugun qatnashdingiz: <b>{status.attempt.score}/10</b> to'g'ri javob. Tangalar: <b>🪙 {status.attempt.coins}</b>
                  {status.attempt.prize > status.attempt.coins ? ` (kun oxirida jami ${status.attempt.prize} tanga bo'ladi)` : ''}
                </div>
              ) : quiz ? (
                <form className="form" onSubmit={submit}>
                  {quiz.map((q, qi) => (
                    <div className="quiz-q" key={qi}>
                      <div className="quiz-title">{qi + 1}. {q.question}</div>
                      <div className="quiz-options">
                        {q.options.map((opt, oi) => (
                          <label key={oi} className={'quiz-opt' + (answers[qi] === oi ? ' active' : '')}>
                            <input
                              type="radio"
                              name={'q' + qi}
                              checked={answers[qi] === oi}
                              onChange={() => setAnswers({ ...answers, [qi]: oi })}
                            />
                            {opt}
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                  <button className="btn primary" disabled={busy}>{busy ? 'Yuborilmoqda...' : 'Javoblarni yuborish'}</button>
                </form>
              ) : status.registered ? (
                <button className="btn primary" onClick={register} disabled={busy}>Savollarni boshlash</button>
              ) : status.open ? (
                <button className="btn primary" onClick={register} disabled={busy}>{busy ? 'Ro\'yxatdan o\'tilmoqda...' : 'Ro\'yxatdan o\'tish va savollarni olish'}</button>
              ) : (
                <div className="muted">Ro'yxatdan o'tish har kuni soat 18:00 da ochiladi. Keyin qayta kiring.</div>
              )}
            </div>
          </div>

          <div className="card table-card">
            <h2>Haftalik reyting ({status.weekKey})</h2>
            {status.leaderboard.length === 0 ? (
              <div className="empty">Bu hafta hali natija yo'q.</div>
            ) : (
              <table className="table">
                <thead><tr><th>O'rin</th><th>O'quvchi</th><th>Guruh</th><th>Sana</th><th>To'g'ri javob</th><th>Tanga</th></tr></thead>
                <tbody>
                  {status.leaderboard.map((r) => (
                    <tr key={r.studentId + r.date} className={r.studentId === user.id ? 'me' : ''}>
                      <td><b>{r.place <= 3 ? ['🥇', '🥈', '🥉'][r.place - 1] : r.place}</b></td>
                      <td>{r.name}</td>
                      <td>{r.group}</td>
                      <td>{r.date}</td>
                      <td>{r.score}/10</td>
                      <td>🪙 {r.prize || r.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </>
  );
}

/* ---------------- Faollar jadvali ---------------- */
function ActivityPage({ user }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/activity').then(setData).catch((e) => setError(e.message));
  }, []);
  if (error) return <div className="alert error">{error}</div>;
  if (!data) return <div className="muted">Yuklanmoqda...</div>;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Faollar jadvali</h1>
          <p className="muted">Uy ishlari va ustoz rag'bati orqali tanga yig'ing. Top 3 o'quvchi "Maktab faoli" sertifikatini oladi.</p>
        </div>
      </div>
      <div className="podium">
        {data.ranking.slice(0, 3).map((r) => (
          <div key={r.id} className={`podium-card p${r.place} ${r.id === user.id ? 'me' : ''}`}>
            <div className="podium-medal">{r.place === 1 ? '🥇' : r.place === 2 ? '🥈' : '🥉'}</div>
            <div className="podium-name">{r.firstName} {r.lastName}</div>
            <div className="podium-group">{r.group}</div>
            <div className="podium-coins">🪙 {r.coins}</div>
          </div>
        ))}
      </div>
      <div className="card table-card">
        <table className="table">
          <thead>
            <tr><th>O'rin</th><th>O'quvchi</th><th>Guruh</th><th>Tangalar</th></tr>
          </thead>
          <tbody>
            {data.ranking.map((r) => (
              <tr key={r.id} className={r.id === user.id ? 'me' : ''}>
                <td><b>{r.place}</b></td>
                <td>{r.firstName} {r.lastName} {r.id === user.id && <span className="tag blue">Siz</span>}</td>
                <td>{r.group}</td>
                <td>🪙 {r.coins}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- Sertifikat ---------------- */
// Toshkent vaqti bo'yicha hafta kuni (0 — yakshanba, 5 — juma)
function tashkentDayOfWeek() {
  return new Date(Date.now() + 5 * 60 * 60 * 1000).getUTCDay();
}

function CertificatePage({ user }) {
  const [data, setData] = useState(null);
  const [now, setNow] = useState(() => tashkentDayOfWeek());
  useEffect(() => {
    api('/activity').then(setData);
    const t = setInterval(() => setNow(tashkentDayOfWeek()), 60000);
    return () => clearInterval(t);
  }, []);
  if (!data) return <div className="muted">Yuklanmoqda...</div>;
  const me = data.ranking.find((r) => r.id === user.id);
  const isFriday = now === 5;
  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Sertifikat</h1>
          <p className="muted">Top 3 o'quvchi ko'k rangli "Maktab faoli" sertifikatini oladi. Sertifikat har haftaning juma kuni ochiladi.</p>
        </div>
      </div>
      {!isFriday ? (
        <div className="card">
          <h2>Sertifikat juma kuni ochiladi</h2>
          <p>Sertifikat faqat har haftaning juma kuni ochiladi. Boshqa kunlarda bu bo'lim yopiq turadi.</p>
          {me && <p className="muted">Faollar jadvalida hozirgi o'rningiz: <b>{me.place}</b>, tangalaringiz: <b>{me.coins || 0}</b>.</p>}
        </div>
      ) : me && me.place <= 3 ? (
        <Certificate student={user} place={me.place} coins={me.coins} onPrint={() => window.print()} />
      ) : (
        <div className="card">
          <h2>Sertifikat hali yo'q</h2>
          <p>Faollar jadvalida hozirgi o'rningiz: <b>{me?.place || '—'}</b>, tangalaringiz: <b>{me?.coins || 0}</b>.</p>
          <p className="muted">Top 3 ga kirsangiz, shu yerda ko'k rangli "Maktab faoli" sertifikati paydo bo'ladi.</p>
        </div>
      )}
    </>
  );
}

/* ---------------- Profil / Face ID ---------------- */
function ProfilePage({ user, onUserUpdate }) {
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const enroll = async (descriptor) => {
    setMsg('');
    setError('');
    try {
      const res = await api('/face-enroll', { method: 'POST', body: { role: 'student', id: user.id, descriptor } });
      onUserUpdate(res.user);
      setMsg('Face ID muvaffaqiyatli ulandi. Endi Face ID tabidan kirishingiz mumkin.');
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Profil va Face ID</h1>
          <p className="muted">Yuzingizni ro'yxatga oling va keyin login/parolsiz Face ID bilan kiring.</p>
        </div>
      </div>
      <div className="grid-2">
        <div className="card">
          <h2>Ma'lumotlar</h2>
          <div className="kv"><span>Ism familiya</span><b>{user.firstName} {user.lastName}</b></div>
          <div className="kv"><span>Guruh</span><b>{user.group} ({user.subgroup === 2 ? 2 : 1}-guruh)</b></div>
          <div className="kv"><span>Login</span><b>{user.login}</b></div>
          <div className="kv"><span>Face ID</span><b>{user.hasFace ? '✅ Ulangan' : '❌ Ulanmagan'}</b></div>
        </div>
        <div className="card">
          <h2>{user.hasFace ? 'Face ID ni yangilash' : 'Face ID ni ulash'}</h2>
          {msg && <div className="alert ok">{msg}</div>}
          {error && <div className="alert error">{error}</div>}
          <FaceCapture onScan={enroll} buttonLabel={user.hasFace ? 'Yuzni qayta ro\'yxatga olish' : 'Face ID ni ro\'yxatga olish'} />
        </div>
      </div>
    </>
  );
}

/* ---------------- App ---------------- */
export default function StudentApp({ session, onLogout, onUserUpdate }) {
  const user = session.user;
  const [overview, setOverview] = useState(null);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    api(`/students/${user.id}/overview`).then(setOverview).catch(() => {});
  }, [user.id, user.hasFace]);
  useEffect(() => {
    const loadUnread = () => {
      api(`/notifications?role=student&id=${encodeURIComponent(user.id)}`)
        .then((d) => setUnread(d.unread || 0))
        .catch(() => {});
    };
    loadUnread();
    const t = setInterval(loadUnread, 15000);
    return () => clearInterval(t);
  }, [user.id]);

  const nav = [
    { to: '/student', label: 'Bosh sahifa', icon: '🏠', end: true },
    { to: '/student/contest', label: 'Bellashuv', icon: '⚡' },
    { to: '/student/mock', label: 'Mock', icon: '📝' },
    { to: '/student/bsb', label: 'BSB ga tayyorgarlik', icon: '📘' },
    { to: '/student/chsb', label: 'CHSB ga tayyorgarlik', icon: '📗' },
    { to: '/student/homework', label: 'Uyga vazifalar', icon: '📚', badge: overview?.pendingHomework || 0 },
    { to: '/student/notifications', label: 'Bildirishnomalar', icon: '🔔', badge: unread },
    { to: '/student/activity', label: 'Faollar jadvali', icon: '🏆' },
    { to: '/student/certificate', label: 'Sertifikat', icon: '🎖️' },
    { to: '/student/profile', label: 'Profil / Face ID', icon: '🙂' },
  ];

  return (
    <Layout brand="Muhandislik maktabi" roleLabel="O'quvchi" user={user} nav={nav} onLogout={onLogout}>
      <Routes>
        <Route index element={<Home user={user} />} />
        <Route path="contest" element={<ContestPage user={user} />} />
        <Route path="mock" element={<MockPage user={user} />} />
        <Route path="bsb" element={<PrepPage type="bsb" user={user} />} />
        <Route path="chsb" element={<PrepPage type="chsb" user={user} />} />
        <Route path="homework" element={<HomeworkPage user={user} />} />
        <Route path="notifications" element={<StudentNotifications user={user} />} />
        <Route path="activity" element={<ActivityPage user={user} />} />
        <Route path="certificate" element={<CertificatePage user={user} />} />
        <Route path="profile" element={<ProfilePage user={user} onUserUpdate={onUserUpdate} />} />
      </Routes>
    </Layout>
  );
}
