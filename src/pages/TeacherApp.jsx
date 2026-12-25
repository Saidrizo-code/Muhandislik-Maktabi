import { Fragment, useCallback, useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import FaceCapture from '../components/FaceCapture.jsx';
import { ChsbTestsAdminPage } from './AdminApp.jsx';
import { TeacherNotifications } from '../components/Notifications.jsx';
import { api } from '../lib/api.js';

function useDashboard(userId) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    api(`/teachers/${userId}/dashboard`).then(setData).catch((e) => setError(e.message));
  }, [userId]);
  useEffect(load, [load]);
  return { data, error, reload: load };
}

/* ---------------- Uy ishlari (guruhlar bo'yicha) ---------------- */
function HomeworkTab({ user, data, reload }) {
  const [selected, setSelected] = useState('');
  const [form, setForm] = useState({ title: '', subject: '', description: '', deadline: '', uploadRequired: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  if (!data) return <div className="muted">Yuklanmoqda...</div>;
  const ownGroups = data.groups || [];
  const active = ownGroups.includes(selected) ? selected : (ownGroups[0] || '');
  const homeworks = data.homeworks.filter((h) => h.group === active);

  const create = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!form.title || !form.description) return setError('Nom va shartni kiriting');
    setBusy(true);
    try {
      await api(`/teachers/${user.id}/homework`, {
        method: 'POST',
        body: { ...form, subject: form.subject || data.subject, group: active },
      });
      setMsg(
        form.uploadRequired
          ? "Uy ishi qo'yildi va guruh o'quvchilariga ko'rindi."
          : "Uy ishi qo'yildi. O'quvchilar uni yuklamaydi, ballni siz berasiz."
      );
      setForm({ title: '', subject: '', description: '', deadline: '', uploadRequired: form.uploadRequired });
      reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    if (!confirm('Uy ishini o\'chirasizmi?')) return;
    await api(`/homework/${id}`, { method: 'DELETE' });
    reload();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Uy ishlari</h1>
          <p className="muted">Sizning sinflaringiz: {ownGroups.join(', ') || '—'}{data.split ? ` • ${data.subgroup}-guruh` : ''}. Faqat o'z sinflaringizni ko'rasiz.</p>
        </div>
      </div>

      <div className="group-grid">
        {ownGroups.map((g) => (
          <button
            key={g}
            className={'group-card own' + (g === active ? ' active' : '')}
            onClick={() => setSelected(g)}
          >
            <div className="group-name">{g}</div>
            <div className="group-sub">{data.split ? `${data.subgroup}-guruh` : 'Butun sinf'}</div>
          </button>
        ))}
      </div>

      {ownGroups.length === 0 ? (
        <div className="card locked-box">
          <h2>Sinf biriktirilmagan</h2>
          <p>Admin sizga sinf biriktirishini kuting.</p>
        </div>
      ) : (
        <>
          <div className="card">
            <h2>Yangi uy ishi qo'yish — {active}{data.split ? ` (${data.subgroup}-guruh)` : ''}</h2>
            <form className="form grid-form" onSubmit={create}>
              <label>
                Uy ishi nomi
                <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Masalan: 12-mashq" />
              </label>
              <label>
                Fan
                <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder={data.subject || 'Matematika'} />
              </label>
              <label>
                Muddat (ixtiyoriy)
                <input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
              </label>
              <label className="span-2">
                Uy ishi sharti (AI shu shart bilan solishtiradi)
                <textarea rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Vazifa shartini batafsil yozing..." />
              </label>
              <div className="span-2">
                <div className="muted small" style={{ marginBottom: 6 }}>O'quvchi bu uy ishini yuklaydimi?</div>
                <div className="tabs inline">
                  <button
                    type="button"
                    className={form.uploadRequired ? 'active' : ''}
                    onClick={() => setForm({ ...form, uploadRequired: true })}
                  >
                    Yuklanadi
                  </button>
                  <button
                    type="button"
                    className={!form.uploadRequired ? 'active' : ''}
                    onClick={() => setForm({ ...form, uploadRequired: false })}
                  >
                    Yuklanmaydi
                  </button>
                </div>
                <div className="muted small" style={{ marginTop: 6 }}>
                  {form.uploadRequired
                    ? "O'quvchi javobni yuklaydi. Siz tekshirilgan ishlar bo'limida ball berasiz."
                    : "O'quvchi yuklamaydi. Siz 'Qo'lda baholash' bo'limida o'zingiz ball berasiz."}
                </div>
              </div>
              {error && <div className="alert error span-2">{error}</div>}
              {msg && <div className="alert ok span-2">{msg}</div>}
              <div className="span-2">
                <button className="btn primary" disabled={busy}>{busy ? 'Saqlanmoqda...' : 'Uy ishini qo\'yish'}</button>
              </div>
            </form>
          </div>

          <div className="card">
            <h2>{active}{data.split ? ` (${data.subgroup}-guruh)` : ''} uy ishlari ({homeworks.length})</h2>
            {homeworks.length === 0 && <div className="empty">Hozircha uy ishi yo'q.</div>}
            <div className="item-list">
              {homeworks.map((hw) => (
                <div className="item sub-card" key={hw.id}>
                  <div className="item-head">
                    <div>
                      <div className="item-title">{hw.title}</div>
                      <div className="tags">
                        {hw.subject && <span className="tag blue">{hw.subject}</span>}
                        {hw.subgroup && <span className="tag">{hw.subgroup}-guruh</span>}
                        {hw.deadline && <span className="tag">Muddat: {hw.deadline}</span>}
                        {hw.uploadRequired === false ? (
                          <span className="tag red">O'quvchi yuklamaydi</span>
                        ) : (
                          <span className="tag">Yukladi: {hw.submissionsCount}/{hw.studentsCount}</span>
                        )}
                      </div>
                    </div>
                    <button className="btn danger small" onClick={() => remove(hw.id)}>O'chirish</button>
                  </div>
                  <p className="item-desc pre-line">{hw.description}</p>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
}

/* ---------------- Tekshirilmagan uy ishlari ---------------- */
function UncheckedTab({ data, reload }) {
  const [comments, setComments] = useState({});
  const [coins, setCoins] = useState({});
  const [busyId, setBusyId] = useState(null);

  if (!data) return <div className="muted">Yuklanmoqda...</div>;

  const check = async (id, status) => {
    setBusyId(id);
    try {
      await api(`/submissions/${id}/check`, {
        method: 'PUT',
        body: { status, comment: comments[id] || '', coins: status === 'accepted' ? coins[id] || 0 : 0 },
      });
      reload();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Tekshirilmagan uy ishlari</h1>
          <p className="muted">AI tekshirgan, ustoz ko'rigini kutayotgan ishlar. 1 hafta ichida tekshirilmasa, "Uy ishi bajarilmadi" bo'limiga o'tadi. Uy ishi uchun tanga: 0 dan 10 gacha (0 bo'lsa qizil ko'rinadi).</p>
        </div>
      </div>
      {data.unchecked.length === 0 && <div className="empty">Tekshirilmagan uy ishi yo'q. 🎉</div>}
      <div className="item-list">
        {data.unchecked.map((sub) => (
          <div className="card item" key={sub.id}>
            <div className="item-head">
              <div>
                <div className="item-title">{sub.homeworkTitle}</div>
                <div className="tags">
                  <span className="tag blue">{sub.studentName}</span>
                  {sub.homeworkSubject && <span className="tag">{sub.homeworkSubject}</span>}
                  <span className="tag">Yuborilgan: {new Date(sub.submittedAt).toLocaleString('uz-UZ')}</span>
                </div>
              </div>
              <span className="badge info">AI tekshirdi</span>
            </div>

            <div className="answer-box">
              <div className="ai-sub">O'quvchi javobi:</div>
              <p className="pre-line">{sub.text || '(Javob matni yo\'q)'}</p>
              {sub.fileUrl && (
                <a className="file-link" href={sub.fileUrl} target="_blank" rel="noreferrer">📎 {sub.fileName || 'Faylni ochish'}</a>
              )}
            </div>

            <div className="ai-box">
              <div className="ai-head">
                <span className="ai-title">🤖 Gemini AI xulosasi</span>
                <span className={`score ${sub.aiResult.correct ? 'ok' : 'bad'}`}>{sub.aiResult.score} ball</span>
              </div>
              <p>{sub.aiResult.feedback}</p>
              {sub.aiResult.mistakes?.length > 0 && (
                <>
                  <div className="ai-sub">AI topgan xatolar:</div>
                  <ul className="mistakes">
                    {sub.aiResult.mistakes.map((m, i) => <li key={i}>{m}</li>)}
                  </ul>
                </>
              )}
            </div>

            <div className="check-row">
              <input
                placeholder="Ustoz izohi (ixtiyoriy)"
                value={comments[sub.id] || ''}
                onChange={(e) => setComments({ ...comments, [sub.id]: e.target.value })}
              />
              <input
                type="number"
                min="0"
                max="10"
                title="Tanga (0 dan 10 gacha)"
                className={'coin-input' + (String(coins[sub.id] ?? '') === '0' ? ' zero' : '')}
                placeholder="0-10 🪙"
                value={coins[sub.id] ?? ''}
                onChange={(e) => {
                  const v = e.target.value;
                  const n = v === '' ? '' : String(Math.max(0, Math.min(10, Math.round(Number(v) || 0))));
                  setCoins({ ...coins, [sub.id]: n });
                }}
              />
              <button className="btn primary" disabled={busyId === sub.id} onClick={() => check(sub.id, 'accepted')}>
                ✓ Qabul qilish
              </button>
              <button className="btn danger" disabled={busyId === sub.id} onClick={() => check(sub.id, 'not_done')}>
                ✕ Bajarilmadi
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------------- Qo'lda baholash (o'quvchi yuklamaydigan uy ishlari) ---------------- */
function ManualGradesTab({ data, reload }) {
  const [vals, setVals] = useState({});
  const [busyHw, setBusyHw] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  if (!data) return <div className="muted">Yuklanmoqda...</div>;
  const list = data.manualHomeworks || [];

  const setVal = (key, patch) => setVals((v) => ({ ...v, [key]: { ...v[key], ...patch } }));

  const saveAll = async (hw) => {
    const rows = [];
    for (const g of hw.grades) {
      const key = hw.id + '-' + g.studentId;
      const cur = vals[key] || {};
      const coins = cur.coins ?? (g.coins != null ? String(g.coins) : '');
      if (coins === '') continue;
      const comment = cur.comment ?? g.comment ?? '';
      rows.push({ key, studentId: g.studentId, coins: Number(coins), comment });
    }
    if (!rows.length) return setError("Avval kamida bitta o'quvchiga ball kiriting (0 dan 10 gacha)");
    setError('');
    setMsg('');
    setBusyHw(hw.id);
    let saved = 0;
    let fail = '';
    for (const r of rows) {
      try {
        await api(`/homework/${hw.id}/grade`, {
          method: 'PUT',
          body: { studentId: r.studentId, coins: r.coins, comment: r.comment },
        });
        saved += 1;
        setVals((v) => {
          if (!v[r.key]) return v;
          const n = { ...v };
          delete n[r.key];
          return n;
        });
      } catch (err) {
        fail = err.message;
      }
    }
    setBusyHw('');
    if (fail) setError(fail);
    else setMsg(`Saqlandi: ${saved} ta o'quvchi baholandi.`);
    reload();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Qo'lda baholash</h1>
          <p className="muted">O'quvchi yuklamaydigan uy ishlari. Siz o'zingiz ball berasiz: 0 dan 10 gacha (0 bo'lsa qizil ko'rinadi).</p>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      {msg && <div className="alert ok">{msg}</div>}
      {list.length === 0 && <div className="empty">O'quvchi yuklamaydigan uy ishi yo'q.</div>}
      {list.map((hw) => (
        <div className="card" key={hw.id}>
          <div className="item-head">
            <div>
              <div className="item-title">{hw.title}</div>
              <div className="tags">
                {hw.subject && <span className="tag blue">{hw.subject}</span>}
                {hw.group && <span className="tag">{hw.group}{hw.subgroup ? ` • ${hw.subgroup}-guruh` : ''}</span>}
                {hw.deadline && <span className="tag">Muddat: {hw.deadline}</span>}
                <span className="tag red">O'quvchi yuklamaydi</span>
              </div>
            </div>
          </div>
          <p className="item-desc pre-line">{hw.description}</p>
          <div className="table-card">
            <table className="table">
              <thead>
                <tr><th>O'quvchi</th><th>Ball (0–10)</th><th>Izoh</th><th>Holat</th></tr>
              </thead>
              <tbody>
                {hw.grades.map((g) => {
                  const key = hw.id + '-' + g.studentId;
                  const cur = vals[key] || {};
                  const coinVal = cur.coins ?? (g.coins != null ? String(g.coins) : '');
                  const commentVal = cur.comment ?? g.comment ?? '';
                  return (
                    <tr key={g.studentId}>
                      <td><b>{g.name}</b></td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max="10"
                          className={'coin-input' + (String(coinVal) === '0' ? ' zero' : '')}
                          placeholder="0-10 🪙"
                          value={coinVal}
                          onChange={(e) => {
                            const v = e.target.value;
                            const n = v === '' ? '' : String(Math.max(0, Math.min(10, Math.round(Number(v) || 0))));
                            setVal(key, { coins: n });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          placeholder="Ustoz izohi (ixtiyoriy)"
                          value={commentVal}
                          onChange={(e) => setVal(key, { comment: e.target.value })}
                        />
                      </td>
                      <td>
                        {g.checkedAt ? (
                          <span className={`coin-pill${g.coins > 0 ? '' : ' zero'}`}>🪙 {g.coins}</span>
                        ) : (
                          <span className="badge warn">Baholanmagan</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {hw.grades.length === 0 && <tr><td colSpan={4} className="muted">Bu guruhda o'quvchi yo'q</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn primary" disabled={busyHw === hw.id || hw.grades.length === 0} onClick={() => saveAll(hw)}>
              {busyHw === hw.id ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </div>
      ))}
    </>
  );
}

/* ---------------- BSB / CHSB tayyorgarlik materiallari (ustoz yuklaydi) ---------------- */
function TeacherPrepPage() {
  const [type, setType] = useState('bsb');
  const [prep, setPrep] = useState({ bsb: [], chsb: [] });
  const [form, setForm] = useState({ title: '', subject: '', content: '' });
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api('/prep').then(setPrep).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const add = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!form.title.trim()) return setError('Nomini kiriting');
    setBusy(true);
    try {
      await api('/prep', { method: 'POST', body: { ...form, type: 'bsb' } });
      setForm({ title: '', subject: '', content: '' });
      setMsg("Savollar qo'shildi.");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    if (!confirm("Savollarni o'chirasizmi?")) return;
    await api(`/prep/bsb/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>BSB / CHSB tayyorgarlik</h1>
          <p className="muted">BSB uchun faqat savollar yuklanadi. CHSB uchun testlar yuklanadi.</p>
        </div>
      </div>
      <div className="tabs inline">
        <button className={type === 'bsb' ? 'active' : ''} onClick={() => { setType('bsb'); setMsg(''); setError(''); }}>BSB savollari</button>
        <button className={type === 'chsb' ? 'active' : ''} onClick={() => { setType('chsb'); setMsg(''); setError(''); }}>CHSB testlar</button>
      </div>
      {type === 'bsb' ? (
        <>
          <div className="card">
            <h2>BSB uchun savol qo'shish</h2>
            <form className="form grid-form" onSubmit={add}>
              <label>Nomi<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
              <label>Fan<input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Matematika" /></label>
              <label className="span-2">Savollar<textarea rows={6} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="Savollarni yozing..." /></label>
              {error && <div className="alert error span-2">{error}</div>}
              {msg && <div className="alert ok span-2">{msg}</div>}
              <div className="span-2"><button className="btn primary" disabled={busy}>{busy ? 'Saqlanmoqda...' : "Qo'shish"}</button></div>
            </form>
          </div>
          <div className="item-list">
            {(prep.bsb || []).map((it) => (
              <div className="card item" key={it.id}>
                <div className="item-head">
                  <div>
                    <div className="item-title">{it.title}</div>
                    {it.subject && <div className="tags"><span className="tag blue">{it.subject}</span></div>}
                    {it.content && <pre className="pre">{it.content}</pre>}
                  </div>
                  <button className="btn danger small" onClick={() => remove(it.id)}>O'chirish</button>
                </div>
              </div>
            ))}
            {(prep.bsb || []).length === 0 && <div className="empty">Savol yo'q.</div>}
          </div>
        </>
      ) : (
        <ChsbTestsAdminPage />
      )}
    </>
  );
}

/* ---------------- Uy ishi bajarilmadi ---------------- */
function NotDoneTab({ data }) {
  if (!data) return <div className="muted">Yuklanmoqda...</div>;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Uy ishi bajarilmadi</h1>
          <p className="muted">Muddati o'tgan yoki 1 hafta ichida tekshirilmagan / bajarilmagan uy ishlari.</p>
        </div>
      </div>
      {data.notDone.length === 0 && <div className="empty">Bajarilmagan uy ishi yo'q. 🎉</div>}
      <div className="card table-card">
        {data.notDone.length > 0 && (
          <table className="table">
            <thead>
              <tr><th>O'quvchi</th><th>Uy ishi</th><th>Fan</th><th>Sabab</th><th>Muddat</th></tr>
            </thead>
            <tbody>
              {data.notDone.map((n) => (
                <tr key={n.id}>
                  <td><b>{n.studentName}</b></td>
                  <td>{n.homeworkTitle}</td>
                  <td>{n.homeworkSubject || '—'}</td>
                  <td><span className="badge bad">{n.reason}</span></td>
                  <td>{n.deadline || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

/* ---------------- Davomat ---------------- */
const TG_LABEL = {
  sent: { text: 'Telegramga yuborildi', cls: 'ok' },
  no_token: { text: 'Telegram sozlanmagan', cls: 'warn' },
  no_group: { text: 'Guruh ID yo\'q', cls: 'warn' },
  failed: { text: 'Telegramga chiqmadi', cls: 'bad' },
};

const KIND_LABEL = {
  face_login: '🙂 Face ID',
  home: '📸 Uydan rasm',
  marked: '📷 Davomat',
};
const STATUS_LABEL = {
  keldi: '✅ Keldi',
  kech_qoldi: '⏰ Kech qoldi',
  ketdi: '🚪 Ketdi',
};

function AttendanceTab({ user }) {
  const [date, setDate] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [markMsg, setMarkMsg] = useState('');
  const [markErr, setMarkErr] = useState('');
  const [faceId, setFaceId] = useState('');
  const [faceMsg, setFaceMsg] = useState('');
  const [faceErr, setFaceErr] = useState('');

  const load = useCallback(() => {
    const q = date ? `?date=${date}` : '';
    api(`/teachers/${user.id}/attendance${q}`).then(setData).catch((e) => setError(e.message));
  }, [user.id, date]);
  useEffect(load, [load]);

  const enrollFace = async (descriptor) => {
    setFaceErr('');
    setFaceMsg('');
    if (!faceId) {
      setFaceErr("Avval o'quvchini tanlang");
      return false;
    }
    try {
      await api('/face-enroll', { method: 'POST', body: { role: 'student', id: faceId, descriptor } });
      setFaceMsg("Face ID qo'shildi. Endi o'quvchi Face ID bilan kirishi mumkin.");
      setFaceId('');
      return true;
    } catch (err) {
      setFaceErr(err.message);
      return false;
    }
  };

  const markByFace = async (descriptor, image) => {
    setMarkErr('');
    setMarkMsg('');
    try {
      const res = await api('/attendance/face', {
        method: 'POST',
        body: { descriptor, image, teacherId: user.id },
      });
      const st = { keldi: 'keldi', kech_qoldi: 'kech qoldi', ketdi: 'ketdi' }[res.record.status] || 'davomat qilindi';
      const tgText = res.telegram?.ok ? 'Telegramga yuborildi' : 'Telegramga chiqmadi';
      setMarkMsg(`Davomat qilindi: ${res.record.studentName} — ${st}. ${tgText}.`);
      load();
      return true;
    } catch (err) {
      setMarkErr(err.message);
      return false;
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Davomat</h1>
          <p className="muted">Face ID bilan kirishlar va o'zingiz qilgan davomat shu yerga tushadi.</p>
        </div>
        <input type="date" value={date || data?.date || ''} onChange={(e) => setDate(e.target.value)} style={{ maxWidth: 180 }} />
      </div>
      {error && <div className="alert error">{error}</div>}
      {data && (
        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div className="card">
            <h2>Face ID qo'shish ({data.groupLabel || data.group})</h2>
            <p className="muted small">O'quvchining yuzini kameraga skanerlab, Face ID sini qo'shing.</p>
            <div className="form">
              <label>
                O'quvchi
                <select value={faceId} onChange={(e) => { setFaceId(e.target.value); setFaceMsg(''); setFaceErr(''); }}>
                  <option value="">Tanlang...</option>
                  {(data.students || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              {faceMsg && <div className="alert ok">{faceMsg}</div>}
              {faceErr && <div className="alert error">{faceErr}</div>}
              {faceId ? (
                <FaceCapture key={faceId} onScan={enrollFace} buttonLabel="Face ID qo'shish" />
              ) : (
                <div className="muted small">Avval o'quvchini tanlang, keyin kamera ochiladi.</div>
              )}
            </div>
          </div>
          <div className="card">
            <h2>Davomat qilish ({data.groupLabel || data.group})</h2>
            <p className="muted small">Tugmani bosing, kamera ochiladi. O'quvchi yuzi Face ID dan topilsa, davomat qilinadi va rasm Telegramga yuboriladi.</p>
            <div className="form">
              {markMsg && <div className="alert ok">{markMsg}</div>}
              {markErr && <div className="alert error">{markErr}</div>}
              <FaceCapture onScan={markByFace} buttonLabel="Davomat qilish" />
            </div>
          </div>
        </div>
      )}
      {data && data.reports && data.reports.length > 0 && (
        <div className="card" style={{ marginBottom: 14 }}>
          <h2>Kunlik davomat hisoboti — {data.date}</h2>
          <p className="muted small">Har kuni soat 16:00 dan keyin hisobot tuzilib, Telegram guruhlariga yuboriladi.</p>
          <div className="report-list">
            {data.reports.map((r) => (
              <div key={r.group} className="report-item">
                <div className="report-head">
                  <b>{r.group}</b>
                  <span className="badge ok">Davomat: {r.percent}%</span>
                  <span className="muted small">Jami: {r.total} • ✅ Keldi: {r.keldi} • ⏰ Kech qoldi: {r.late} • 🚪 Ketdi: {r.left} • ❌ Kelmadi: {r.absent}</span>
                </div>
                {r.absentList.length > 0 && <div className="small">❌ Kelmaganlar: {r.absentList.join(', ')}</div>}
                {r.lateList.length > 0 && <div className="small">⏰ Kech qolganlar: {r.lateList.join(', ')}</div>}
                {r.leftList.length > 0 && <div className="small">🚪 Ketganlar: {r.leftList.join(', ')}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
      {data && (
        <>
          <div className="stat-grid">
            <div className="stat-card blue">
              <div className="stat-icon">👥</div>
              <div className="stat-value">{data.studentsCount}</div>
              <div className="stat-label">Guruh o'quvchilari</div>
            </div>
            <div className="stat-card green">
              <div className="stat-icon">✅</div>
              <div className="stat-value">{data.presentToday}</div>
              <div className="stat-label">Davomat qilganlar ({data.date})</div>
            </div>
            <div className="stat-card gold">
              <div className="stat-icon">📷</div>
              <div className="stat-value">{data.records.length}</div>
              <div className="stat-label">Jami yozuvlar</div>
            </div>
          </div>
          <div className="card table-card">
            <h2>{data.groupLabel || data.group} davomati — {data.date}</h2>
            {data.records.length === 0 ? (
              <div className="empty">Bu kunda davomat yo'q.</div>
            ) : (
              <table className="table">
                <thead><tr><th>Vaqt</th><th>O'quvchi</th><th>Turi</th><th>Telegram</th><th>Rasm</th></tr></thead>
                <tbody>
                  {data.records.map((r) => {
                    const tg = TG_LABEL[r.telegram] || { text: r.telegram, cls: 'warn' };
                    return (
                      <tr key={r.id}>
                        <td>{r.time}</td>
                        <td><b>{r.studentName}</b></td>
                        <td>{STATUS_LABEL[r.status] || KIND_LABEL[r.kind] || r.kind}</td>
                        <td><span className={`badge ${tg.cls}`}>{tg.text}</span></td>
                        <td>{r.photoUrl && <a className="file-link" href={r.photoUrl} target="_blank" rel="noreferrer">Ko'rish</a>}</td>
                      </tr>
                    );
                  })}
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
function ActivityTab({ user, data, reload }) {
  const [ranking, setRanking] = useState([]);
  const [studentId, setStudentId] = useState('');
  const [amount, setAmount] = useState(5);
  const [reason, setReason] = useState('Ustoz rag\'bati');
  const [msg, setMsg] = useState('');

  const loadRanking = useCallback(() => {
    api('/activity').then((d) => setRanking(d.ranking));
  }, []);
  useEffect(loadRanking, [loadRanking]);

  const award = async (e) => {
    e.preventDefault();
    if (!studentId) return;
    await api('/coins', { method: 'POST', body: { studentId, amount, reason } });
    setMsg('Tanga qo\'shildi');
    loadRanking();
    reload();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Faollar jadvali</h1>
          <p className="muted">Top 3 o'quvchi ko'k "Maktab faoli" sertifikatini oladi. O'z guruhingiz o'quvchilariga tanga bering.</p>
        </div>
      </div>
      <div className="grid-2">
        <div className="card">
          <h2>Tanga berish ({data?.groupLabel || data?.group})</h2>
          <form className="form" onSubmit={award}>
            <label>
              O'quvchi
              <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                <option value="">Tanlang...</option>
                {data?.students.map((s) => <option key={s.id} value={s.id}>{s.name} (🪙 {s.coins})</option>)}
              </select>
            </label>
            <label>
              Tanga miqdori
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </label>
            <label>
              Sabab
              <input value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            {msg && <div className="alert ok">{msg}</div>}
            <button className="btn primary">Tanga berish</button>
          </form>
        </div>
        <div className="card table-card">
          <h2>Umumiy reyting</h2>
          <table className="table">
            <thead><tr><th>#</th><th>O'quvchi</th><th>Guruh</th><th>🪙</th></tr></thead>
            <tbody>
              {ranking.map((r) => (
                <tr key={r.id}>
                  <td><b>{r.place}</b></td>
                  <td>{r.firstName} {r.lastName}</td>
                  <td>{r.group}</td>
                  <td>{r.coins}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/* ---------------- Sinf nazorati (faqat sinf rahbarlarida) ---------------- */
const TODAY_LABEL = {
  keldi: { text: '✅ Erta keldi', cls: 'ok' },
  kech_qoldi: { text: '⏰ Kech qoldi', cls: 'warn' },
  ketdi: { text: '🚪 Ketdi', cls: 'info' },
  marked: { text: '📷 Davomat', cls: 'info' },
  absent: { text: '❌ Kelmadi', cls: 'bad' },
};

function ClassControlPage({ user }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [groupIdx, setGroupIdx] = useState(0);
  const [date, setDate] = useState('');

  const load = useCallback(() => {
    api(`/teachers/${user.id}/class${date ? `?date=${date}` : ''}`).then(setData).catch((e) => setError(e.message));
  }, [user.id, date]);
  useEffect(load, [load]);

  if (error) return <div className="alert error">{error}</div>;
  if (!data) return <div className="muted">Yuklanmoqda...</div>;

  if (!data.classes?.length) {
    return (
      <>
        <div className="page-head"><div><h1>Sinf nazorati</h1></div></div>
        <div className="card"><h2>Sinf rahbari emas</h2><p>Bu bo'lim faqat sinf rahbarlarida ko'rinadi.</p></div>
      </>
    );
  }

  const cls = data.classes[Math.min(groupIdx, data.classes.length - 1)];
  const t = cls.today;
  let lastLetter = '';

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Sinf nazorati</h1>
          <p className="muted">Sinf rahbari paneli. O'quvchilar familiyasining bosh harfi bo'yicha tartiblangan.</p>
        </div>
        <input type="date" value={date || data.date || ''} onChange={(e) => setDate(e.target.value)} style={{ maxWidth: 180 }} />
      </div>
      {data.classes.length > 1 && (
        <div className="tabs inline">
          {data.classes.map((c, i) => (
            <button key={c.group} className={i === groupIdx ? 'active' : ''} onClick={() => setGroupIdx(i)}>{c.group}</button>
          ))}
        </div>
      )}
      <div className="stat-grid">
        <div className="stat-card blue"><div className="stat-icon">👥</div><div className="stat-value">{t.total}</div><div className="stat-label">{cls.group} o'quvchilari</div></div>
        <div className="stat-card green"><div className="stat-icon">✅</div><div className="stat-value">{t.early.length}</div><div className="stat-label">Erta keldi (04:00–09:00)</div></div>
        <div className="stat-card gold"><div className="stat-icon">⏰</div><div className="stat-value">{t.late.length}</div><div className="stat-label">Kech qoldi (09:00–12:15)</div></div>
        <div className="stat-card red"><div className="stat-icon">❌</div><div className="stat-value">{t.absent.length}</div><div className="stat-label">Kelmadi</div></div>
      </div>
      <div className="card" style={{ marginBottom: 14 }}>
        <h2>Kunlik davomat — {cls.date}</h2>
        <div className="small">✅ Erta kelganlar: {t.early.length ? t.early.map((x) => `${x.name} (${x.time})`).join(', ') : '—'}</div>
        <div className="small">⏰ Kech qolganlar: {t.late.length ? t.late.map((x) => `${x.name} (${x.time})`).join(', ') : '—'}</div>
        <div className="small">🚪 Ketganlar: {t.left.length ? t.left.map((x) => `${x.name} (${x.time})`).join(', ') : '—'}</div>
        <div className="small"><b>❌ Kelmaganlar: {t.absent.length ? t.absent.join(', ') : '—'}</b></div>
      </div>
      <div className="card table-card">
        <h2>O'quvchilar ro'yxati — {cls.group} ({cls.students.length})</h2>
        <table className="table">
          <thead>
            <tr><th>Familiya Ism</th><th>Ota-ona telefoni</th><th>Uy ishi</th><th>CHSB</th><th>Bugun</th><th>🪙</th></tr>
          </thead>
          <tbody>
            {cls.students.map((s) => {
              const letter = (s.lastName || '?').charAt(0).toUpperCase();
              const showLetter = letter !== lastLetter;
              lastLetter = letter;
              const st = TODAY_LABEL[s.todayStatus] || TODAY_LABEL.marked;
              return (
                <Fragment key={s.id}>
                  {showLetter && <tr className="letter-row"><td colSpan={6}>{letter}</td></tr>}
                  <tr>
                    <td><b>{s.lastName} {s.firstName}</b>{s.subgroup === 2 && <> <span className="tag">2-guruh</span></>}</td>
                    <td>{s.parentPhone ? <a href={`tel:${s.parentPhone.replace(/\s+/g, '')}`}>{s.parentPhone}</a> : <span className="muted">—</span>}</td>
                    <td><b>{s.homeworkDone}/{s.homeworkTotal}</b>{s.homeworkTotal > s.homeworkDone && <> <span className="badge warn">bajarilmagan</span></>}</td>
                    <td>
                      {s.chsbCount === 0 ? <span className="muted">—</span> : (
                        <>
                          <b className={s.chsbAvg < 60 ? 'zero-text' : ''}>{s.chsbAvg}%</b>{' '}
                          <span className="muted small">({s.chsbCount} test)</span>
                          {s.chsbLast[0] && <div className="muted small">{s.chsbLast[0].title}: {s.chsbLast[0].correct}/{s.chsbLast[0].total}</div>}
                        </>
                      )}
                    </td>
                    <td><span className={`badge ${st.cls}`}>{st.text}</span>{s.todayTime && <span className="muted small"> {s.todayTime}</span>}</td>
                    <td>{s.coins}</td>
                  </tr>
                </Fragment>
              );
            })}
            {cls.students.length === 0 && <tr><td colSpan={6} className="muted">Bu sinfda o'quvchi yo'q.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- BSB / CHSB natijalari (ustoz qo'shadi) ---------------- */
function TeacherResultsPage({ user, data }) {
  const [kind, setKind] = useState('bsb');
  const [meta, setMeta] = useState({ subjects: [] });
  const [group, setGroup] = useState('');
  const [studentId, setStudentId] = useState('');
  const [subject, setSubject] = useState('');
  const [score, setScore] = useState('');
  const [date, setDate] = useState('');
  const [list, setList] = useState([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api('/meta').then(setMeta).catch(() => {}); }, []);

  const students = data?.students || [];
  const studentGroups = [...new Set(students.map((s) => s.group).filter(Boolean))];
  const activeGroup = studentGroups.includes(group) ? group : (studentGroups[0] || '');
  const groupStudents = students.filter((s) => s.group === activeGroup);

  const load = useCallback(() => {
    api(`/${kind}-results${activeGroup ? '?group=' + encodeURIComponent(activeGroup) : ''}`).then(setList).catch((e) => setError(e.message));
  }, [kind, activeGroup]);
  useEffect(load, [load]);

  const add = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!studentId) return setError("O'quvchini tanlang");
    if (score === '') return setError('Ballni kiriting');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('studentId', studentId);
      fd.append('subject', subject || data?.subject || '');
      fd.append('score', score);
      fd.append('date', date);
      const res = await api(`/${kind}-results`, { method: 'POST', body: fd });
      setMsg(`Natija qo'shildi: ${res.score} ball = +${res.coinsAwarded} tanga`);
      setScore('');
      setDate('');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    if (!confirm("Natijani o'chirasizmi? Tangalar ham qaytarib olinadi.")) return;
    await api(`/${kind}-results/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>BSB / CHSB natijalari</h1>
          <p className="muted">Natijalarni ustozlar qo'shadi. 1 ball = 1 tanga. Admin faqat natijalarni ko'radi.</p>
        </div>
      </div>
      <div className="tabs inline">
        <button className={kind === 'bsb' ? 'active' : ''} onClick={() => { setKind('bsb'); setSubject(''); }}>BSB</button>
        <button className={kind === 'chsb' ? 'active' : ''} onClick={() => { setKind('chsb'); setSubject(''); }}>CHSB</button>
      </div>
      <div className="card">
        <h2>Yangi natija qo'shish</h2>
        <form className="form grid-form" onSubmit={add}>
          <label>Sinf
            <select value={activeGroup} onChange={(e) => { setGroup(e.target.value); setStudentId(''); }}>
              <option value="">Tanlang...</option>
              {studentGroups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <label>O'quvchi
            <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              <option value="">Tanlang...</option>
              {groupStudents.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label>Fan
            <input list="teacher-subjects" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={data?.subject || 'Matematika'} />
            <datalist id="teacher-subjects">
              {(meta.subjects || []).map((s) => <option key={s} value={s} />)}
            </datalist>
          </label>
          <label>Ball (0–100)
            <input type="number" min="0" max="100" value={score} onChange={(e) => setScore(e.target.value)} />
          </label>
          <label>Sana
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          {error && <div className="alert error span-2">{error}</div>}
          {msg && <div className="alert ok span-2">{msg}</div>}
          <div className="span-2"><button className="btn primary" disabled={busy}>{busy ? 'Saqlanmoqda...' : "Natijani qo'shish"}</button></div>
        </form>
      </div>
      <div className="card table-card">
        <h2>{kind.toUpperCase()} natijalari — {activeGroup || '—'}</h2>
        <table className="table">
          <thead><tr><th>Sana</th><th>O'quvchi</th><th>Guruh</th><th>Fan</th><th>Ball</th><th>Tanga</th><th></th></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <td>{r.date}</td>
                <td><b>{r.studentName}</b></td>
                <td>{r.group}</td>
                <td>{r.subject}</td>
                <td className={r.score === 0 ? 'zero-text' : ''}><b>{r.score}</b></td>
                <td><span className={r.score > 0 ? 'coin-pill' : 'coin-pill zero'}>🪙 {r.score}</span></td>
                <td><button className="btn danger small" onClick={() => remove(r.id)}>O'chirish</button></td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={7} className="muted">Natijalar yo'q</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function TeacherApp({ session, onLogout }) {
  const user = session.user;
  const { data, error, reload } = useDashboard(user.id);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const loadUnread = () => {
      api(`/notifications?role=teacher&id=${encodeURIComponent(user.id)}`)
        .then((d) => setUnread(d.unread || 0))
        .catch(() => {});
    };
    loadUnread();
    const t = setInterval(loadUnread, 15000);
    return () => clearInterval(t);
  }, [user.id]);

  const isClassTeacher = (data?.classTeacherGroups || []).length > 0;
  const nav = [
    { to: '/teacher', label: 'Uy ishlari', icon: '📚', end: true },
    { to: '/teacher/attendance', label: 'Davomat', icon: '📷' },
    { to: '/teacher/unchecked', label: 'Tekshirilmagan', icon: '📝', badge: data?.unchecked?.length || 0 },
    { to: '/teacher/manual', label: "Qo'lda baholash", icon: '✍️', badge: (data?.manualHomeworks || []).reduce((n, h) => n + h.grades.filter((g) => g.coins == null).length, 0) },
    { to: '/teacher/notdone', label: 'Uy ishi bajarilmadi', icon: '⚠️', badge: data?.notDone?.length || 0 },
    { to: '/teacher/results', label: 'BSB / CHSB natijalari', icon: '🎯' },
    { to: '/teacher/prep', label: 'BSB / CHSB tayyorgarlik', icon: '📘' },
    ...(isClassTeacher ? [{ to: '/teacher/class-control', label: 'Sinf nazorati', icon: '🏫' }] : []),
    { to: '/teacher/notifications', label: 'Bildirishnomalar', icon: '🔔', badge: unread },
    { to: '/teacher/activity', label: 'Faollar jadvali', icon: '🏆' },
  ];
  return (
    <Layout brand="Muhandislik maktabi" roleLabel={`Ustoz • ${user.subject || user.group}`} user={user} nav={nav} onLogout={onLogout}>
      {error && <div className="alert error">{error}</div>}
      <Routes>
        <Route index element={<HomeworkTab user={user} data={data} reload={reload} />} />
        <Route path="attendance" element={<AttendanceTab user={user} />} />
        <Route path="unchecked" element={<UncheckedTab data={data} reload={reload} />} />
        <Route path="manual" element={<ManualGradesTab data={data} reload={reload} />} />
        <Route path="notdone" element={<NotDoneTab data={data} />} />
        <Route path="results" element={<TeacherResultsPage user={user} data={data} />} />
        <Route path="prep" element={<TeacherPrepPage />} />
        <Route path="class-control" element={<ClassControlPage user={user} />} />
        <Route path="notifications" element={<TeacherNotifications user={user} students={data?.allStudents || []} groups={data?.groups || []} />} />
        <Route path="activity" element={<ActivityTab user={user} data={data} reload={reload} />} />
      </Routes>
    </Layout>
  );
}
