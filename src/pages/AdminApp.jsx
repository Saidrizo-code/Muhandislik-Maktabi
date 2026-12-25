import { useCallback, useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import FaceCapture from '../components/FaceCapture.jsx';
import PhotoCapture from '../components/PhotoCapture.jsx';
import { NotificationItem, isRedNotification } from '../components/Notifications.jsx';
import { api } from '../lib/api.js';

const QUARTERS = [1, 2, 3, 4];
const EMPTY_STUDENT = { firstName: '', lastName: '', login: '', password: '', group: '', subgroup: 1, parentPhone: '', missedDays: 0, grades: {}, coins: 0 };
const EMPTY_TEACHER = { firstName: '', lastName: '', login: '', password: '', subject: '', groups: [], subgroup: 1 };
const DEFAULT_SPLIT = ['Matematika', 'Fizika', 'Ingliz tili'];

function Modal({ title, onClose, children }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------------- O'quvchilar ---------------- */
function StudentsPage({ meta }) {
  const [list, setList] = useState([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null); // {..student} or null
  const [faceStudent, setFaceStudent] = useState(null);

  const load = useCallback(() => {
    api('/students').then(setList).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const openNew = () => setForm({ ...EMPTY_STUDENT, group: meta.groups[0], subgroup: 1, grades: { 1: '', 2: '', 3: '', 4: '' } });
  const openEdit = (s) => setForm({ ...s, password: '', subgroup: s.subgroup || 1, grades: { 1: s.grades?.[1] ?? '', 2: s.grades?.[2] ?? '', 3: s.grades?.[3] ?? '', 4: s.grades?.[4] ?? '' } });

  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const grades = {};
      for (const q of QUARTERS) {
        const v = Number(form.grades?.[q]);
        if (v) grades[q] = v;
      }
      const body = { ...form, grades };
      if (form.id) {
        if (!body.password) delete body.password;
        await api(`/students/${form.id}`, { method: 'PUT', body });
      } else {
        await api('/students', { method: 'POST', body });
      }
      setForm(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (s) => {
    if (!confirm(`${s.firstName} ${s.lastName} ni o'chirasizmi?`)) return;
    await api(`/students/${s.id}`, { method: 'DELETE' });
    load();
  };

  const enrollFace = async (descriptor) => {
    try {
      const res = await api('/face-enroll', { method: 'POST', body: { role: 'student', id: faceStudent.id, descriptor } });
      setList((l) => l.map((x) => (x.id === faceStudent.id ? res.user : x)));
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
          <h1>O'quvchilar</h1>
          <p className="muted">Har bir o'quvchiga ism, familiya, login va parol beriladi. Face ID ni ham shu yerda ulash mumkin.</p>
        </div>
        <button className="btn primary" onClick={openNew}>+ Yangi o'quvchi</button>
      </div>
      {error && !form && <div className="alert error">{error}</div>}
      <div className="card table-card">
        <table className="table">
          <thead>
            <tr><th>Ism familiya</th><th>Guruh</th><th>Kichik guruh</th><th>Ota-ona tel</th><th>Login</th><th>Parol</th><th>Kechikkan kun</th><th>Baholar (1-4)</th><th>🪙</th><th>Face ID</th><th></th></tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id}>
                <td><b>{s.firstName} {s.lastName}</b></td>
                <td>{s.group}</td>
                <td>{s.subgroup || 1}-guruh</td>
                <td>{s.parentPhone || '—'}</td>
                <td><code>{s.login}</code></td>
                <td><code>{s.password || '(yashirin)'}</code></td>
                <td>{s.missedDays}</td>
                <td>{QUARTERS.map((q) => s.grades?.[q] ?? '—').join(' / ')}</td>
                <td>{s.coins || 0}</td>
                <td>
                  {s.hasFace ? '✅' : '—'}{' '}
                  <button className="btn ghost small" onClick={() => setFaceStudent(s)}>Face ID</button>
                </td>
                <td className="row-actions">
                  <button className="btn ghost small" onClick={() => openEdit(s)}>Tahrirlash</button>
                  <button className="btn danger small" onClick={() => remove(s)}>O'chirish</button>
                </td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={11} className="muted">O'quvchilar yo'q</td></tr>}
          </tbody>
        </table>
      </div>

      {form && (
        <Modal title={form.id ? 'O\'quvchini tahrirlash' : 'Yangi o\'quvchi'} onClose={() => setForm(null)}>
          <form className="form grid-form" onSubmit={save}>
            <label>Ism<input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></label>
            <label>Familiya<input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></label>
            <label>Guruh
              <select value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })}>
                {meta.groups.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </label>
            <label>Kichik guruh (Matematika / Fizika / Ingliz tili uchun)
              <select value={form.subgroup || 1} onChange={(e) => setForm({ ...form, subgroup: Number(e.target.value) })}>
                <option value={1}>1-guruh</option>
                <option value={2}>2-guruh</option>
              </select>
            </label>
            <label>Ota-ona telefoni<input value={form.parentPhone || ''} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} placeholder="+998 90 123 45 67" /></label>
            <label>Login<input value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} placeholder="Masalan: 7.01-05" /></label>
            <label>Parol<input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={form.id ? 'O\'zgartirmaslik uchun bo\'sh qoldiring' : 'Parol'} /></label>
            <label>Kechikkan kunlar soni<input type="number" value={form.missedDays} onChange={(e) => setForm({ ...form, missedDays: e.target.value })} /></label>
            {QUARTERS.map((q) => (
              <label key={q}>{q}-chorak bahosi
                <select value={form.grades?.[q] ?? ''} onChange={(e) => setForm({ ...form, grades: { ...form.grades, [q]: e.target.value } })}>
                  <option value="">—</option>
                  {[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </label>
            ))}
            <label>Tangalar<input type="number" value={form.coins} onChange={(e) => setForm({ ...form, coins: e.target.value })} /></label>
            {error && <div className="alert error span-2">{error}</div>}
            <div className="span-2 modal-actions">
              <button type="button" className="btn ghost" onClick={() => setForm(null)}>Bekor qilish</button>
              <button className="btn primary">Saqlash</button>
            </div>
          </form>
        </Modal>
      )}

      {faceStudent && (
        <Modal title={`Face ID — ${faceStudent.firstName} ${faceStudent.lastName}`} onClose={() => setFaceStudent(null)}>
          <p className="muted small">O'quvchi kameraga qarasin. Yuz ma'lumoti saqlanadi va Face ID orqali kirish mumkin bo'ladi.</p>
          <FaceCapture onScan={enrollFace} />
        </Modal>
      )}
    </>
  );
}

/* ---------------- Ustozlar ---------------- */
function TeachersPage({ meta }) {
  const [list, setList] = useState([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [faceTeacher, setFaceTeacher] = useState(null);

  const load = useCallback(() => {
    api('/teachers').then(setList).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const splitSubjects = meta.splitSubjects || DEFAULT_SPLIT;
  const openNew = () => setForm({ ...EMPTY_TEACHER, subject: meta.subjects[0] || '', groups: [meta.groups[0]], subgroup: 1 });
  const openEdit = (t) => setForm({
    ...t,
    password: '',
    subject: t.subject || meta.subjects[0] || '',
    groups: t.groups?.length ? t.groups : (t.group ? [t.group] : []),
    subgroup: t.subgroup || 1,
  });
  const toggleGroup = (g) => {
    const has = form.groups.includes(g);
    setForm({ ...form, groups: has ? form.groups.filter((x) => x !== g) : [...form.groups, g] });
  };

  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const body = { ...form };
      if (!splitSubjects.includes(body.subject)) body.subgroup = null;
      if (form.id) {
        if (!body.password) delete body.password;
        await api(`/teachers/${form.id}`, { method: 'PUT', body });
      } else {
        await api('/teachers', { method: 'POST', body });
      }
      setForm(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (t) => {
    if (!confirm(`${t.firstName} ${t.lastName} ni o'chirasizmi?`)) return;
    await api(`/teachers/${t.id}`, { method: 'DELETE' });
    load();
  };

  const enrollFace = async (descriptor) => {
    try {
      await api('/face-enroll', { method: 'POST', body: { role: 'teacher', id: faceTeacher.id, descriptor } });
      return true;
    } catch {
      return false;
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Ustozlar</h1>
          <p className="muted">Har bir ustozga fan, bir nechta sinf va login beriladi. Matematika, Fizika va Ingliz tilida ustoz kichik guruhni (1 yoki 2) tanlaydi. Boshqa fanlarda butun sinf beriladi.</p>
        </div>
        <button className="btn primary" onClick={openNew}>+ Yangi ustoz</button>
      </div>
      {error && !form && <div className="alert error">{error}</div>}
      <div className="card table-card">
        <table className="table">
          <thead><tr><th>Ism familiya</th><th>Fan</th><th>Sinflar</th><th>Kichik guruh</th><th>Login</th><th>Parol</th><th>Face ID</th><th></th></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id}>
                <td><b>{t.firstName} {t.lastName}</b></td>
                <td>{t.subject || '—'}</td>
                <td>{(t.groups?.length ? t.groups : (t.group ? [t.group] : [])).join(', ') || '—'}</td>
                <td>{splitSubjects.includes(t.subject) ? `${t.subgroup || 1}-guruh` : 'Butun sinf'}</td>
                <td><code>{t.login}</code></td>
                <td><code>{t.password || '(yashirin)'}</code></td>
                <td>{t.hasFace ? '✅' : '—'} <button className="btn ghost small" onClick={() => setFaceTeacher(t)}>Face ID</button></td>
                <td className="row-actions">
                  <button className="btn ghost small" onClick={() => openEdit(t)}>Tahrirlash</button>
                  <button className="btn danger small" onClick={() => remove(t)}>O'chirish</button>
                </td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={8} className="muted">Ustozlar yo'q</td></tr>}
          </tbody>
        </table>
      </div>

      {form && (
        <Modal title={form.id ? 'Ustozni tahrirlash' : 'Yangi ustoz'} onClose={() => setForm(null)}>
          <form className="form grid-form" onSubmit={save}>
            <label>Ism<input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></label>
            <label>Familiya<input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></label>
            <label>Fan
              <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
                {meta.subjects.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            {splitSubjects.includes(form.subject) && (
              <label>Kichik guruh
                <select value={form.subgroup || 1} onChange={(e) => setForm({ ...form, subgroup: Number(e.target.value) })}>
                  <option value={1}>1-guruh</option>
                  <option value={2}>2-guruh</option>
                </select>
              </label>
            )}
            <div className="span-2">
              <div className="muted small" style={{ marginBottom: 6 }}>Sinflar (bir nechta tanlash mumkin)</div>
              <div className="check-grid">
                {meta.groups.map((g) => (
                  <label key={g} className="check-item">
                    <input type="checkbox" checked={form.groups.includes(g)} onChange={() => toggleGroup(g)} />
                    {g}
                  </label>
                ))}
              </div>
            </div>
            <label>Login<input value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} /></label>
            <label>Parol<input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={form.id ? 'O\'zgartirmaslik uchun bo\'sh qoldiring' : 'Parol'} /></label>
            <div className="span-2" />
            {error && <div className="alert error span-2">{error}</div>}
            <div className="span-2 modal-actions">
              <button type="button" className="btn ghost" onClick={() => setForm(null)}>Bekor qilish</button>
              <button className="btn primary">Saqlash</button>
            </div>
          </form>
        </Modal>
      )}

      {faceTeacher && (
        <Modal title={`Face ID — ${faceTeacher.firstName} ${faceTeacher.lastName}`} onClose={() => setFaceTeacher(null)}>
          <FaceCapture onScan={enrollFace} />
        </Modal>
      )}
    </>
  );
}

/* ---------------- Mocklar ---------------- */
function MocksPage({ meta }) {
  const [list, setList] = useState([]);
  const [form, setForm] = useState({ title: '', subject: '', date: '', group: 'all', description: '' });
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(() => api('/mocks').then(setList), []);
  useEffect(() => { load(); }, [load]);

  const add = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await api('/mocks', { method: 'POST', body: form });
      setForm({ title: '', subject: '', date: '', group: 'all', description: '' });
      setMsg('Mock qo\'shildi');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (id) => {
    if (!confirm('Mockni o\'chirasizmi?')) return;
    await api(`/mocks/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mocklar</h1>
          <p className="muted">Admin mock qo'shadi. O'quvchilar o'z guruhiga tegishli mocklarni ko'radi.</p>
        </div>
      </div>
      <div className="card">
        <h2>Yangi mock qo'shish</h2>
        <form className="form grid-form" onSubmit={add}>
          <label>Mock nomi<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Masalan: Matematikadan 2-mock" /></label>
          <label>Fan<input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Matematika" /></label>
          <label>Sana<input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
          <label>Guruh
            <select value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })}>
              <option value="all">Barcha guruhlar</option>
              {meta.groups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <label className="span-2">Tavsif<textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          {error && <div className="alert error span-2">{error}</div>}
          {msg && <div className="alert ok span-2">{msg}</div>}
          <div className="span-2"><button className="btn primary">Mock qo'shish</button></div>
        </form>
      </div>
      <div className="item-list">
        {list.map((m) => (
          <div className="card item" key={m.id}>
            <div className="item-head">
              <div>
                <div className="item-title">{m.title}</div>
                <div className="tags">
                  {m.subject && <span className="tag blue">{m.subject}</span>}
                  {m.date && <span className="tag">📅 {m.date}</span>}
                  <span className="tag">{m.group === 'all' ? 'Barcha guruhlar' : m.group}</span>
                </div>
                {m.description && <p className="item-desc">{m.description}</p>}
              </div>
              <button className="btn danger small" onClick={() => remove(m.id)}>O'chirish</button>
            </div>
          </div>
        ))}
        {list.length === 0 && <div className="empty">Mocklar yo'q.</div>}
      </div>
    </>
  );
}

/* ---------------- BSB savollar (faqat dasturchi ko'radi) ---------------- */
function PrepAdminPage() {
  const type = 'bsb';
  const [prep, setPrep] = useState({ bsb: [], chsb: [] });
  const [form, setForm] = useState({ title: '', subject: '', content: '' });
  const [error, setError] = useState('');

  const load = useCallback(() => api('/prep').then(setPrep), []);
  useEffect(() => { load(); }, [load]);

  const add = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api('/prep', { method: 'POST', body: { ...form, type } });
      setForm({ title: '', subject: '', content: '' });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (id) => {
    await api(`/prep/${type}/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>BSB savollar</h1>
          <p className="muted">BSB uchun faqat savollar yuklanadi. CHSB — testlar bo'limida.</p>
        </div>
      </div>
      <div className="card">
        <h2>BSB uchun savol qo'shish</h2>
        <form className="form grid-form" onSubmit={add}>
          <label>Nomi<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <label>Fan<input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></label>
          <label className="span-2">Savollar<textarea rows={6} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="Savollarni yozing..." /></label>
          {error && <div className="alert error span-2">{error}</div>}
          <div className="span-2"><button className="btn primary">Qo'shish</button></div>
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
  );
}

/* ---------------- CHSB testlar ---------------- */
const CHSB_DEFAULT_SUBJECTS = ['Algebra', 'Geometriya', 'Ingliz tili', 'Fizika'];

export function ChsbTestsAdminPage({ meta }) {
  const [groups, setGroups] = useState(meta?.groups || []);
  useEffect(() => {
    if (!meta?.groups) api('/meta').then((m) => setGroups(m.groups || [])).catch(() => {});
  }, [meta]);
  const [tests, setTests] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [title, setTitle] = useState('');
  const [group, setGroup] = useState('all');
  const [subjects, setSubjects] = useState(CHSB_DEFAULT_SUBJECTS);
  const [custom, setCustom] = useState('');
  const [file, setFile] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    api('/chsb-tests?admin=1').then(setTests).catch((e) => setError(e.message));
    api('/chsb-tests/results?admin=1').then(setAttempts).catch(() => {});
  }, []);
  useEffect(load, [load]);

  const toggleSubject = (s) => {
    setSubjects((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };
  const addCustom = () => {
    const v = custom.trim();
    if (!v) return;
    if (!subjects.includes(v)) setSubjects([...subjects, v]);
    setCustom('');
  };

  const parseFile = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!file) return setError('Avval Word, Excel yoki matn faylini tanlang');
    if (!subjects.length) return setError('Kamida bitta fan tanlang');
    setBusy(true);
    setQuestions([]);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('subjects', subjects.join(','));
      const res = await api('/chsb-tests/parse', { method: 'POST', body: fd });
      setQuestions(res.questions || []);
      setFileName(res.fileName || file.name);
      setMsg(`AI ${res.questions.length} ta savolni ajratdi. Tekshirib, "Testni saqlash" ni bosing.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const saveTest = async () => {
    setError('');
    setMsg('');
    if (!title.trim()) return setError('Test nomini kiriting');
    if (!questions.length) return setError('Avval faylni yuklab, savollarni ajratib oling');
    setBusy(true);
    try {
      const res = await api('/chsb-tests', { method: 'POST', body: { title, group, subjects, questions, fileName } });
      setMsg(`Test saqlandi: ${res.questionCount} ta savol (${Object.entries(res.subjectCounts).map(([s, n]) => `${s}: ${n}`).join(', ')})`);
      setTitle('');
      setGroup('all');
      setSubjects(CHSB_DEFAULT_SUBJECTS);
      setFile(null);
      setQuestions([]);
      setFileName('');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const removeTest = async (id) => {
    if (!confirm("Testni va uning natijalarini o'chirasizmi?")) return;
    await api(`/chsb-tests/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>CHSB testlar</h1>
          <p className="muted">Fanlarni bitta testga birlashtiring, Word/Excel faylni yuklang — AI savol va to'g'ri javoblarni ajratadi. To'g'ri javoblar o'quvchiga ko'rinmaydi, test oxirida server tekshiradi.</p>
        </div>
      </div>
      <div className="card">
        <h2>Yangi CHSB test</h2>
        <div className="form grid-form">
          <label>Test nomi<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="1-chorak CHSB" /></label>
          <label>Guruh
            <select value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="all">Barcha guruhlar</option>
              {groups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <div className="span-2">
            <div className="muted small" style={{ marginBottom: 6 }}>Fanlar (bitta ramkada birlashadi)</div>
            <div className="subject-chips">
              {subjects.map((s) => (
                <span className="subject-chip" key={s}>
                  {s}
                  <button type="button" onClick={() => toggleSubject(s)} title="Olib tashlash">×</button>
                </span>
              ))}
            </div>
            <div className="subject-add">
              {CHSB_DEFAULT_SUBJECTS.filter((s) => !subjects.includes(s)).map((s) => (
                <button type="button" key={s} className="btn small" onClick={() => toggleSubject(s)}>+ {s}</button>
              ))}
              <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Boshqa fan nomi (masalan Ona tili)" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} />
              <button type="button" className="btn small" onClick={addCustom}>Fan qo'shish</button>
            </div>
          </div>
          <label className="span-2">Fayl (Word .docx, Excel .xlsx/.xls, .csv, .txt)
            <input type="file" accept=".docx,.xlsx,.xls,.csv,.txt,.md" onChange={(e) => { setFile(e.target.files[0] || null); setQuestions([]); setMsg(''); }} />
          </label>
          {error && <div className="alert error span-2">{error}</div>}
          {msg && <div className="alert ok span-2">{msg}</div>}
          <div className="span-2" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn primary" disabled={busy} onClick={parseFile}>{busy ? 'AI o\'qimoqda...' : 'AI orqali savollarni ajratish'}</button>
            <button type="button" className="btn" disabled={busy || !questions.length} onClick={saveTest}>Testni saqlash ({questions.length} savol)</button>
          </div>
        </div>
      </div>
      {questions.length > 0 && (
        <div className="card">
          <h2>Ajratilgan savollar ({questions.length})</h2>
          <div className="item-list">
            {questions.map((q, i) => (
              <div className="quiz-q" key={i}>
                <div className="item-head">
                  <div className="quiz-title">{i + 1}. {q.question}</div>
                  <button type="button" className="btn danger small" onClick={() => setQuestions(questions.filter((_, idx) => idx !== i))}>O'chirish</button>
                </div>
                <div className="tags"><span className="tag blue">{q.subject}</span></div>
                {q.options && q.options.length > 0 && (
                  <div className="muted small" style={{ marginTop: 6 }}>
                    {q.options.map((o, oi) => <div key={oi}>{String.fromCharCode(65 + oi)}) {o}</div>)}
                  </div>
                )}
                <div className="chsb-answer ok">To'g'ri javob: {q.answer}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="item-list">
        {tests.map((t) => (
          <div className="card item" key={t.id}>
            <div className="item-head">
              <div>
                <div className="item-title">{t.title}</div>
                <div className="tags">
                  {t.subjects.map((s) => <span className="tag blue" key={s}>{s}: {t.subjectCounts[s] || 0}</span>)}
                  <span className="tag">Jami: {t.questionCount} savol</span>
                  <span className="tag">{t.group === 'all' ? 'Barcha guruhlar' : t.group}</span>
                  {t.fileName && <span className="tag">📄 {t.fileName}</span>}
                </div>
              </div>
              <button className="btn danger small" onClick={() => removeTest(t.id)}>O'chirish</button>
            </div>
          </div>
        ))}
        {tests.length === 0 && <div className="empty">CHSB test yo'q.</div>}
      </div>
      {attempts.length > 0 && (
        <div className="card table-card">
          <h2>O'quvchilar natijalari</h2>
          <table className="table">
            <thead><tr><th>Sana</th><th>O'quvchi</th><th>Guruh</th><th>Test</th><th>Foiz</th><th>To'g'ri / Xato</th><th>Fanlar bo'yicha xato</th></tr></thead>
            <tbody>
              {attempts.map((a) => (
                <tr key={a.id}>
                  <td>{(a.createdAt || '').slice(0, 10)}</td>
                  <td><b>{a.studentName}</b></td>
                  <td>{a.group}</td>
                  <td>{a.testTitle}</td>
                  <td className={a.percent < 60 ? 'zero-text' : ''}><b>{a.percent}%</b></td>
                  <td>{a.correct} / {a.wrong}</td>
                  <td>{Object.entries(a.bySubject || {}).map(([s, v]) => `${s}: ${v.wrong}`).join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ---------------- Faollar jadvali ---------------- */
function ActivityAdminPage() {
  const [ranking, setRanking] = useState([]);
  const [students, setStudents] = useState([]);
  const [studentId, setStudentId] = useState('');
  const [amount, setAmount] = useState(5);
  const [reason, setReason] = useState('Admin rag\'bati');
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    api('/activity').then((d) => setRanking(d.ranking));
    api('/students').then(setStudents);
  }, []);
  useEffect(load, [load]);

  const award = async (e) => {
    e.preventDefault();
    if (!studentId) return;
    await api('/coins', { method: 'POST', body: { studentId, amount, reason } });
    setMsg('Tanga qo\'shildi');
    load();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Faollar jadvali</h1>
          <p className="muted">Top 3 o'quvchi ko'k rangli "Maktab faoli" sertifikatini oladi.</p>
        </div>
      </div>
      <div className="grid-2">
        <div className="card">
          <h2>Tanga berish</h2>
          <form className="form" onSubmit={award}>
            <label>O'quvchi
              <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                <option value="">Tanlang...</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.group}) — 🪙 {s.coins || 0}</option>)}
              </select>
            </label>
            <label>Tanga miqdori<input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
            <label>Sabab<input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
            {msg && <div className="alert ok">{msg}</div>}
            <button className="btn primary">Tanga berish</button>
          </form>
        </div>
        <div className="card table-card">
          <h2>Reyting</h2>
          <table className="table">
            <thead><tr><th>#</th><th>O'quvchi</th><th>Guruh</th><th>🪙</th></tr></thead>
            <tbody>
              {ranking.map((r) => (
                <tr key={r.id} className={r.place <= 3 ? 'top3' : ''}>
                  <td><b>{r.place <= 3 ? ['🥇', '🥈', '🥉'][r.place - 1] : r.place}</b></td>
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

/* ---------------- Davomat ---------------- */
const TG_LABEL = {
  sent: { text: 'Telegramga yuborildi', cls: 'ok' },
  no_token: { text: 'Bot token yo\'q', cls: 'warn' },
  no_group: { text: 'Guruh ID yo\'q', cls: 'warn' },
  failed: { text: 'Yuborilmadi', cls: 'bad' },
};
const KIND_LABEL = {
  face_login: '🙂 Face ID',
  home: '📸 Uydan rasm',
  marked: '📷 Davomat',
  teacher: '👨‍🏫 Ustoz',
};
const STATUS_LABEL = {
  keldi: '✅ Keldi',
  kech_qoldi: '⏰ Kech qoldi',
  ketdi: '🚪 Ketdi',
};
function attendanceKindText(r) {
  if (STATUS_LABEL[r.status]) return (r.kind === 'teacher' ? '👨‍🏫 ' : '') + STATUS_LABEL[r.status];
  return KIND_LABEL[r.kind] || r.kind;
}

function AttendanceAdminPage({ meta }) {
  const [group, setGroup] = useState('');
  const [date, setDate] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [students, setStudents] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [markMsg, setMarkMsg] = useState('');
  const [markErr, setMarkErr] = useState('');
  const [reports, setReports] = useState([]);
  const [faceKind, setFaceKind] = useState('student');
  const [faceId, setFaceId] = useState('');
  const [faceMsg, setFaceMsg] = useState('');
  const [faceErr, setFaceErr] = useState('');

  const load = useCallback(() => {
    const q = new URLSearchParams();
    if (group) q.set('group', group);
    if (date) q.set('date', date);
    api('/attendance' + (q.toString() ? '?' + q.toString() : '')).then(setData).catch((e) => setError(e.message));
    api('/attendance/reports' + (date ? '?date=' + date : '')).then((d) => setReports(d.reports || [])).catch(() => {});
  }, [group, date]);
  useEffect(load, [load]);
  useEffect(() => {
    api('/students').then(setStudents).catch(() => {});
    api('/teachers').then(setTeachers).catch(() => {});
  }, []);

  const enrollFace = async (descriptor) => {
    setFaceErr('');
    setFaceMsg('');
    if (!faceId) {
      setFaceErr(faceKind === 'student' ? "Avval o'quvchini tanlang" : 'Avval ustozni tanlang');
      return false;
    }
    try {
      await api('/face-enroll', { method: 'POST', body: { role: faceKind, id: faceId, descriptor } });
      setFaceMsg('Face ID qo\'shildi. Endi bu kishi Face ID bilan kirishi mumkin.');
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
      const res = await api('/attendance/face', { method: 'POST', body: { descriptor, image } });
      const st = { keldi: 'keldi', kech_qoldi: 'kech qoldi', ketdi: 'ketdi' }[res.record.status] || 'davomat qilindi';
      const tgText = res.telegram?.ok ? 'Telegramga yuborildi' : 'Telegramga chiqmadi';
      const msg = `Davomat qilindi: ${res.record.studentName} — ${st}. ${tgText}.`;
      setMarkMsg(msg);
      load();
      return msg;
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
          <p className="muted">Face ID bilan kirishlar, o'quvchi va ustoz davomati. Telegram holati ham ko'rinadi.</p>
        </div>
        <div className="filter-row">
          <select value={group} onChange={(e) => setGroup(e.target.value)} style={{ maxWidth: 140 }}>
            <option value="">Barcha guruhlar</option>
            {meta.groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ maxWidth: 170 }} />
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="grid-2" style={{ marginBottom: 14 }}>
        <div className="card">
          <h2>Face ID qo'shish</h2>
          <p className="muted small">O'quvchi yoki ustozning yuzini kameraga skanerlab, Face ID sini qo'shing.</p>
          <div className="form">
            <label>
              Kimga Face ID
              <select value={faceKind} onChange={(e) => { setFaceKind(e.target.value); setFaceId(''); setFaceMsg(''); setFaceErr(''); }}>
                <option value="student">O'quvchi</option>
                <option value="teacher">Ustoz</option>
              </select>
            </label>
            <label>
              {faceKind === 'student' ? "O'quvchi" : 'Ustoz'}
              <select value={faceId} onChange={(e) => { setFaceId(e.target.value); setFaceMsg(''); setFaceErr(''); }}>
                <option value="">Tanlang...</option>
                {faceKind === 'student'
                  ? students.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.group})</option>)
                  : teachers.map((t) => <option key={t.id} value={t.id}>{t.firstName} {t.lastName} ({t.subject || 'ustoz'})</option>)}
              </select>
            </label>
            {faceMsg && <div className="alert ok">{faceMsg}</div>}
            {faceErr && <div className="alert error">{faceErr}</div>}
            {faceId ? (
              <FaceCapture key={faceKind + faceId} onScan={enrollFace} buttonLabel="Face ID qo'shish" />
            ) : (
              <div className="muted small">Avval kishini tanlang, keyin kamera ochiladi.</div>
            )}
          </div>
        </div>
        <div className="card">
          <h2>Davomat qilish</h2>
          <p className="muted small">Tugmani bosing, kamera ochiladi. Yuz Face ID dan topilsa, davomat qilinadi va rasm Telegramga yuboriladi.</p>
          <div className="form">
            {markMsg && <div className="alert ok">{markMsg}</div>}
            {markErr && <div className="alert error">{markErr}</div>}
            <FaceCapture onScan={markByFace} buttonLabel="Davomat qilish" fullscreen continuous />
          </div>
        </div>
      </div>
      {data && !data.telegramConfigured && (
        <div className="alert error">Telegram hali sozlanmagan. Sozlamalar bo'limida bot token va guruh ID larini kiriting.</div>
      )}
      <div className="card" style={{ marginBottom: 14 }}>
        <h2>Kunlik davomat hisoboti{reports[0] ? ` — ${reports[0].date}` : ''}</h2>
        <p className="muted small">Har kuni soat 16:00 dan keyin hisobot tuzilib, Telegram guruhlariga yuboriladi.</p>
        {reports.length === 0 ? <div className="empty">Hisobot uchun o'quvchi topilmadi.</div> : (
          <div className="report-list">
            {reports.map((r) => (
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
        )}
      </div>
      <div className="card table-card">
        {!data ? <div className="muted">Yuklanmoqda...</div> : data.records.length === 0 ? (
          <div className="empty">Davomat yozuvlari yo'q.</div>
        ) : (
          <table className="table">
            <thead><tr><th>Sana</th><th>Vaqt</th><th>Kim</th><th>Guruh</th><th>Turi</th><th>Telegram</th><th>Rasm</th></tr></thead>
            <tbody>
              {data.records.map((r) => {
                const tg = TG_LABEL[r.telegram] || { text: r.telegram, cls: 'warn' };
                return (
                  <tr key={r.id}>
                    <td>{r.date}</td>
                    <td>{r.time}</td>
                    <td><b>{r.studentName}</b></td>
                    <td>{r.group || '—'}</td>
                    <td>{attendanceKindText(r)}</td>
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
  );
}

/* ---------------- BSB / CHSB natijalari ---------------- */
function ResultsPage({ kind }) {
  const label = kind === 'chsb' ? 'CHSB' : 'BSB';
  const endpoint = `/${kind}-results`;
  const [students, setStudents] = useState([]);
  const [list, setList] = useState([]);
  const [form, setForm] = useState({ studentId: '', subject: '', score: '', date: '' });
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    api(endpoint).then(setList);
    api('/students').then(setStudents);
  }, [endpoint]);
  useEffect(load, [load]);

  const add = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const fd = new FormData();
      for (const [k, v] of Object.entries(form)) fd.append(k, v);
      if (photo) fd.append('photo', photo);
      const res = await api(endpoint, { method: 'POST', body: fd });
      setMsg(`Natija qo'shildi: ${res.score} ball = +${res.coinsAwarded} tanga`);
      setForm({ studentId: '', subject: '', score: '', date: '' });
      setPhoto(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (id) => {
    if (!confirm("Natijani o'chirasizmi? Tangalar ham qaytarib olinadi.")) return;
    await api(`${endpoint}/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{label} natijalari</h1>
          <p className="muted">{label} bali: 1 ball = 1 tanga. Natijalarni ustozlar qo'shadi, admin faqat natijalarni ko'radi.</p>
        </div>
      </div>
      <div className="card table-card">
        <table className="table">
          <thead><tr><th>Sana</th><th>O'quvchi</th><th>Guruh</th><th>Fan</th><th>Ball</th><th>Tanga</th><th>Rasm</th><th></th></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <td>{r.date}</td>
                <td><b>{r.studentName}</b></td>
                <td>{r.group}</td>
                <td>{r.subject}</td>
                <td className={r.score === 0 ? 'zero-text' : ''}><b>{r.score}</b></td>
                <td><span className={r.score > 0 ? 'coin-pill' : 'coin-pill zero'}>🪙 {r.score}</span></td>
                <td>{r.photoUrl ? <a className="file-link" href={r.photoUrl} target="_blank" rel="noreferrer">Ko'rish</a> : '—'}</td>
                <td><button className="btn danger small" onClick={() => remove(r.id)}>O'chirish</button></td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={8} className="muted">Natijalar yo'q</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- Sinf rahbarlari ---------------- */
function ClassTeachersPage() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api('/class-teachers').then(setData).catch((e) => setError(e.message));
  }, []);

  const setTeacher = (g, id) => setData({ ...data, classTeachers: { ...data.classTeachers, [g]: id } });

  const save = async (e) => {
    e.preventDefault();
    setMsg('');
    setError('');
    try {
      const res = await api('/class-teachers', { method: 'PUT', body: { classTeachers: data.classTeachers } });
      setData({ ...data, classTeachers: res.classTeachers });
      setMsg('Sinf rahbarlari saqlandi');
    } catch (err) {
      setError(err.message);
    }
  };

  if (!data) return <div className="muted">Yuklanmoqda...</div>;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Sinf rahbarlari</h1>
          <p className="muted">Har bir sinf uchun sinf rahbarini tanlang. Sinf rahbari o'quvchining bosh sahifasida ko'rinadi.</p>
        </div>
      </div>
      {data.teachers.length === 0 && <div className="alert error">Avval ustoz qo'shing.</div>}
      <div className="card">
        <form className="form" onSubmit={save}>
          <div className="grid-form">
            {data.groups.map((g) => (
              <label key={g}>{g} sinfi rahbari
                <select value={data.classTeachers[g] || ''} onChange={(e) => setTeacher(g, e.target.value)}>
                  <option value="">Tanlanmagan</option>
                  {data.teachers.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}{t.subject ? ` (${t.subject})` : ''}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {msg && <div className="alert ok">{msg}</div>}
          {error && <div className="alert error">{error}</div>}
          <div><button className="btn primary">Saqlash</button></div>
        </form>
      </div>
    </>
  );
}

/* ---------------- Bellashuv (admin) ---------------- */
function ContestAdminPage({ meta }) {
  const [list, setList] = useState([]);
  const [status, setStatus] = useState(null);
  const [form, setForm] = useState({ question: '', options: ['', '', '', ''], correct: 0, subject: '', group: 'all' });
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    api('/quiz-questions').then(setList);
    api('/contest/status').then(setStatus).catch(() => {});
  }, []);
  useEffect(load, [load]);

  const add = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await api('/quiz-questions', { method: 'POST', body: form });
      setForm({ question: '', options: ['', '', '', ''], correct: 0, subject: '', group: 'all' });
      setMsg("Savol qo'shildi");
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (id) => {
    if (!confirm("Savolni o'chirasizmi?")) return;
    await api(`/quiz-questions/${id}`, { method: 'DELETE' });
    load();
  };

  const setOption = (i, v) => {
    const options = [...form.options];
    options[i] = v;
    setForm({ ...form, options });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>⚡ Bellashuv</h1>
          <p className="muted">Bellashuv savollari BSB, CHSB va mock materiallaridan avtomatik olinadi. Bu yerga qo'shimcha savollar ham qo'shishingiz mumkin. Ro'yxat har kuni 18:00–18:10 da ochiq.</p>
        </div>
      </div>
      <div className="card">
        <h2>Qo'shimcha savol qo'shish</h2>
        <form className="form grid-form" onSubmit={add}>
          <label className="span-2">Savol<input value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} placeholder="Savol matni" /></label>
          {form.options.map((o, i) => (
            <label key={i}>{i + 1}-variant<input value={o} onChange={(e) => setOption(i, e.target.value)} /></label>
          ))}
          <label>To'g'ri javob
            <select value={form.correct} onChange={(e) => setForm({ ...form, correct: Number(e.target.value) })}>
              {form.options.map((_, i) => <option key={i} value={i}>{i + 1}-variant</option>)}
            </select>
          </label>
          <label>Fan<input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Matematika" /></label>
          <label>Sinf
            <select value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })}>
              <option value="all">Barcha sinflar</option>
              {meta.groups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          {error && <div className="alert error span-2">{error}</div>}
          {msg && <div className="alert ok span-2">{msg}</div>}
          <div className="span-2"><button className="btn primary">Savol qo'shish</button></div>
        </form>
      </div>
      <div className="card table-card">
        <h2>Qo'shilgan savollar ({list.length})</h2>
        {list.length === 0 ? <div className="empty">Qo'shimcha savol yo'q. Materiallardan avtomatik savollar ishlatiladi.</div> : (
          <table className="table">
            <thead><tr><th>Savol</th><th>Variantlar</th><th>To'g'ri</th><th>Fan</th><th>Sinf</th><th></th></tr></thead>
            <tbody>
              {list.map((q) => (
                <tr key={q.id}>
                  <td><b>{q.question}</b></td>
                  <td>{q.options.join(' / ')}</td>
                  <td>{q.options[q.correct]}</td>
                  <td>{q.subject || '—'}</td>
                  <td>{q.group === 'all' ? 'Barcha sinflar' : q.group}</td>
                  <td><button className="btn danger small" onClick={() => remove(q.id)}>O'chirish</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {status && (
        <div className="card table-card">
          <h2>Haftalik reyting ({status.weekKey})</h2>
          {status.leaderboard.length === 0 ? <div className="empty">Bu hafta hali natija yo'q.</div> : (
            <table className="table">
              <thead><tr><th>O'rin</th><th>O'quvchi</th><th>Guruh</th><th>Sana</th><th>To'g'ri javob</th><th>Tanga</th></tr></thead>
              <tbody>
                {status.leaderboard.map((r) => (
                  <tr key={r.studentId + r.date}>
                    <td><b>{r.place}</b></td>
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
      )}
    </>
  );
}

/* ---------------- Bildirishnomalar (admin) ---------------- */
function AdminNotificationsPage({ meta, user }) {
  const isDev = user?.adminRole === 'developer';
  const [tab, setTab] = useState('notice');
  const [data, setData] = useState({ list: [], unread: 0 });
  const [students, setStudents] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [toRole, setToRole] = useState('student');
  const [group, setGroup] = useState(meta.groups[0] || '');
  const [studentId, setStudentId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [kind, setKind] = useState('info');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api(`/notifications?tab=admin&category=${tab}`).then(setData).catch((e) => setError(e.message));
  }, [tab]);

  const removeNotification = async (n) => {
    if (!confirm("Xabarni o'chiramizmi?")) return;
    try {
      await api(`/notifications/${n.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    api('/students').then(setStudents).catch(() => {});
    api('/teachers').then(setTeachers).catch(() => {});
  }, []);

  useEffect(() => {
    api('/notifications/read', { method: 'POST', body: { tab: 'admin', category: tab } })
      .catch(() => {})
      .finally(load);
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [tab, load]);

  const activeGroup = meta.groups.includes(group) ? group : (meta.groups[0] || '');
  const groupStudents = students.filter((s) => s.group === activeGroup);

  const send = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!text.trim()) return setError('Xabar matnini yozing');
    if (toRole === 'student' && !studentId) return setError("Avval sinfni, keyin o'quvchini tanlang");
    if (toRole === 'teacher' && !teacherId) return setError("Ustozni tanlang");
    setBusy(true);
    try {
      await api('/notifications', {
        method: 'POST',
        body: {
          fromRole: isDev ? 'developer' : 'admin',
          fromId: isDev ? user.id : 'admin',
          toRole,
          kind,
          group: toRole === 'student' ? activeGroup : '',
          studentId: toRole === 'student' ? studentId : '',
          teacherId: toRole === 'teacher' ? teacherId : '',
          text,
        },
      });
      setText('');
      setStudentId('');
      setTeacherId('');
      setMsg('Bildirishnoma yuborildi.');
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
          <h1>Bildirishnomalar</h1>
          <p className="muted">Bildirishnomalar (ustoz va admin yozadi) va o'quvchilardan kelgan taklifnomalar. Ogohlantirish, shikoyat va shikoyatli taklifnoma qizil rangda ko'rinadi.</p>
        </div>
      </div>
      <div className="tabs inline">
        <button className={tab === 'notice' ? 'active' : ''} onClick={() => setTab('notice')}>Bildirishnomalar</button>
        <button className={tab === 'taklif' ? 'active' : ''} onClick={() => setTab('taklif')}>Taklifnomalar</button>
      </div>
      {tab === 'notice' && (
        <div className="card">
          <h2>Bildirishnoma yozish</h2>
          <form className="form grid-form" onSubmit={send}>
            <label>Kimga
              <select value={toRole} onChange={(e) => { setToRole(e.target.value); setStudentId(''); setTeacherId(''); }}>
                <option value="student">O'quvchi</option>
                <option value="teacher">Ustoz</option>
              </select>
            </label>
            <label>Turi
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="info">Oddiy</option>
                <option value="warning">Ogohlantirish</option>
                <option value="complaint">Shikoyat</option>
              </select>
            </label>
            {toRole === 'student' ? (
              <>
                <label>Sinf
                  <select value={activeGroup} onChange={(e) => { setGroup(e.target.value); setStudentId(''); }}>
                    {meta.groups.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </label>
                <label>O'quvchi
                  <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                    <option value="">Tanlang...</option>
                    {groupStudents.map((s) => <option key={s.id} value={s.id}>{s.lastName} {s.firstName}</option>)}
                  </select>
                </label>
              </>
            ) : (
              <label>Ustoz
                <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
                  <option value="">Tanlang...</option>
                  {teachers.map((t) => <option key={t.id} value={t.id}>{t.lastName} {t.firstName} ({t.subject || 'ustoz'})</option>)}
                </select>
              </label>
            )}
            <label className="span-2">Xabar
              <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Xabar matnini yozing..." />
            </label>
            {error && <div className="alert error span-2">{error}</div>}
            {msg && <div className="alert ok span-2">{msg}</div>}
            <div className="span-2"><button className="btn primary" disabled={busy}>Yuborish</button></div>
          </form>
        </div>
      )}
      <h2 style={{ marginTop: 18 }}>{tab === 'taklif' ? 'Taklifnomalar' : 'Bildirishnomalar'} ({data.list.length})</h2>
      {data.list.length === 0 ? (
        <div className="empty">{tab === 'taklif' ? "Hozircha taklifnoma yo'q." : "Hozircha bildirishnoma yo'q."}</div>
      ) : (
        <div className="item-list">
          {data.list.map((n) => <NotificationItem key={n.id} n={n} onDelete={isDev ? removeNotification : undefined} />)}
        </div>
      )}
    </>
  );
}

/* ---------------- Adminlar (direktor, direktor o'rinbosari, dasturchi) ---------------- */
const ADMIN_ROLE_LABEL = { director: 'Direktor', vice: "Direktor o'rinbosari", developer: 'Dasturchi' };

function AdminsPage({ me }) {
  const isDev = me.adminRole === 'developer';
  const [list, setList] = useState([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState(null);

  const load = useCallback(() => {
    api('/admins').then(setList).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const openNew = () => setForm({ firstName: '', lastName: '', login: '', password: '', role: 'vice' });
  const openEdit = (a) => setForm({ id: a.id, firstName: a.firstName, lastName: a.lastName || '', login: a.login, password: '', role: a.adminRole || a.role });

  const save = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const body = { ...form };
      if (form.id) {
        if (!body.password) delete body.password;
        await api(`/admins/${form.id}`, { method: 'PUT', body });
      } else {
        await api('/admins', { method: 'POST', body });
      }
      setForm(null);
      setMsg('Saqlandi');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (a) => {
    if (!confirm(`${a.firstName} ${a.lastName} ni adminlar ro'yxatidan o'chiramizmi?`)) return;
    setError('');
    try {
      await api(`/admins/${a.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const roles = isDev ? ['director', 'vice', 'developer'] : ['director', 'vice'];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Adminlar</h1>
          <p className="muted">Direktor, direktor o'rinbosari va dasturchi. Adminlar bir nechta bo'lishi mumkin.</p>
        </div>
        <button className="btn primary" onClick={openNew}>+ Yangi admin</button>
      </div>
      {error && !form && <div className="alert error">{error}</div>}
      {msg && !form && <div className="alert ok">{msg}</div>}
      <div className="card table-card">
        <table className="table">
          <thead><tr><th>Ism familiya</th><th>Lavozim</th><th>Login</th><th>Parol</th><th></th></tr></thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id}>
                <td><b>{a.firstName} {a.lastName}</b>{a.id === me.id ? ' (siz)' : ''}</td>
                <td>{ADMIN_ROLE_LABEL[a.adminRole || a.role] || a.adminRole}</td>
                <td><code>{a.login}</code></td>
                <td><code>{a.password || '(yashirin)'}</code></td>
                <td className="row-actions">
                  <button className="btn ghost small" onClick={() => openEdit(a)}>Tahrirlash</button>
                  <button className="btn danger small" onClick={() => remove(a)}>O'chirish</button>
                </td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={5} className="muted">Adminlar yo'q</td></tr>}
          </tbody>
        </table>
      </div>
      {form && (
        <Modal title={form.id ? 'Adminni tahrirlash' : 'Yangi admin'} onClose={() => setForm(null)}>
          <form className="form grid-form" onSubmit={save}>
            <label>Ism<input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></label>
            <label>Familiya<input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></label>
            <label>Lavozim
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {roles.map((r) => <option key={r} value={r}>{ADMIN_ROLE_LABEL[r]}</option>)}
                {!roles.includes(form.role) && <option value={form.role}>{ADMIN_ROLE_LABEL[form.role] || form.role}</option>}
              </select>
            </label>
            <label>Login<input value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} /></label>
            <label>Parol<input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={form.id ? "O'zgartirmaslik uchun bo'sh qoldiring" : 'Parol'} /></label>
            {error && <div className="alert error span-2">{error}</div>}
            <div className="span-2 modal-actions">
              <button type="button" className="btn ghost" onClick={() => setForm(null)}>Bekor qilish</button>
              <button className="btn primary">Saqlash</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

/* ---------------- Sozlamalar ---------------- */
function SettingsPage({ meta }) {
  const [s, setS] = useState(null);
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { api('/settings').then(setS); }, []);

  const save = async (e) => {
    e.preventDefault();
    setMsg('');
    setError('');
    try {
      const body = {
        quarterEnd: s.quarterEnd,
        coinsForHomework: s.coinsForHomework,
        telegramToken: s.telegramToken || '',
        telegramGroups: s.telegramGroups || {},
        loginVideo: s.loginVideo || '',
      };
      if (pw) body.adminPassword = pw;
      const res = await api('/settings', { method: 'PUT', body });
      setS(res);
      setPw('');
      setMsg('Sozlamalar saqlandi');
    } catch (err) {
      setError(err.message);
    }
  };

  const uploadVideo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg('');
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api('/settings/login-media', { method: 'POST', body: fd });
      setS({ ...s, loginVideo: res.url });
      setMsg('Video yuklandi. Saqlash tugmasini bosing.');
    } catch (err) {
      setError(err.message);
    }
  };

  if (!s) return <div className="muted">Yuklanmoqda...</div>;
  const groups = s.telegramGroups || {};
  const setGroupId = (g, val) => setS({ ...s, telegramGroups: { ...groups, [g]: val } });
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Sozlamalar</h1>
          <p className="muted">Chorak oxiri sanasi asosiy menyudagi "qolgan kunlar" ni hisoblaydi.</p>
        </div>
      </div>
      <div className="card" style={{ maxWidth: 620 }}>
        <form className="form" onSubmit={save}>
          <label>Chorak tugash sanasi<input type="date" value={s.quarterEnd || ''} onChange={(e) => setS({ ...s, quarterEnd: e.target.value })} /></label>
          <label>Uy ishi uchun tanga<input type="number" value={s.coinsForHomework} onChange={(e) => setS({ ...s, coinsForHomework: e.target.value })} /></label>
          <label>Admin parolini o'zgartirish (ixtiyoriy)<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Yangi parol" /></label>
          <h2 style={{ marginTop: 10 }}>Kirish sahifasi dizayni</h2>
          <p className="muted small">Kirish sahifasining chap qismiga video qo'yish mumkin. Bo'sh qoldirilsa, maktab logotipi ko'rinadi.</p>
          <label>Video havolasi (URL)<input value={s.loginVideo || ''} onChange={(e) => setS({ ...s, loginVideo: e.target.value })} placeholder="https://... yoki /uploads/..." /></label>
          <label>Yoki video fayl yuklang (mp4, webm)
            <input type="file" accept="video/*" onChange={uploadVideo} />
          </label>
          {s.loginVideo && <video className="settings-video-preview" src={s.loginVideo} muted loop playsInline controls />}
          <h2 style={{ marginTop: 10 }}>Telegram (Face ID va davomat rasmlari uchun)</h2>
          <p className="muted small">@BotFather dan bot token oling, botni har bir guruhga qo'shing va guruh ID sini kiriting (masalan, -1001234567890). Guruh ID sini bilish uchun botni guruhga qo'shib, guruhga xabar yozing va botning getUpdates natijasida ko'ring.</p>
          <label>Bot token<input value={s.telegramToken || ''} onChange={(e) => setS({ ...s, telegramToken: e.target.value })} placeholder="123456:ABC-DEF..." /></label>
          <div className="grid-form">
            {meta.groups.map((g) => (
              <label key={g}>{g} guruhi ID si
                <input value={groups[g] || ''} onChange={(e) => setGroupId(g, e.target.value)} placeholder="-100..." />
              </label>
            ))}
            <label>Ustozlar davomati uchun guruh ID si
              <input value={groups.teachers || ''} onChange={(e) => setGroupId('teachers', e.target.value)} placeholder="-100..." />
            </label>
          </div>
          {msg && <div className="alert ok">{msg}</div>}
          {error && <div className="alert error">{error}</div>}
          <button className="btn primary">Saqlash</button>
        </form>
      </div>
    </>
  );
}

export default function AdminApp({ session, onLogout }) {
  const [meta, setMeta] = useState({ groups: [], subjects: [] });
  const [unread, setUnread] = useState(0);
  useEffect(() => { api('/meta').then(setMeta); }, []);
  useEffect(() => {
    const loadUnread = () => {
      api('/notifications?tab=admin')
        .then((d) => setUnread(d.unread || 0))
        .catch(() => {});
    };
    loadUnread();
    const t = setInterval(loadUnread, 15000);
    return () => clearInterval(t);
  }, []);
  const user = session.user;
  const isDev = user.adminRole === 'developer';
  const roleLabel = isDev ? 'Dasturchi panel' : user.adminRole === 'director' ? 'Direktor panel' : "Direktor o'rinbosari panel";
  const nav = [
    { to: '/admin', label: "O'quvchilar", icon: '👨‍🎓', end: true },
    { to: '/admin/admins', label: 'Adminlar', icon: '🛡️' },
    { to: '/admin/teachers', label: 'Ustozlar', icon: '👩‍🏫' },
    { to: '/admin/attendance', label: 'Davomat', icon: '📷' },
    { to: '/admin/class-teachers', label: 'Sinf rahbarlari', icon: '🧑‍🏫' },
    { to: '/admin/contest', label: 'Bellashuv', icon: '⚡' },
    { to: '/admin/bsb', label: 'BSB natijalari', icon: '🎯' },
    { to: '/admin/chsb', label: 'CHSB natijalari', icon: '🧪' },
    { to: '/admin/chsb-tests', label: 'CHSB testlar', icon: '📝' },
    { to: '/admin/notifications', label: 'Bildirishnomalar', icon: '🔔', badge: unread },
    ...(isDev ? [{ to: '/admin/prep', label: 'BSB savollar', icon: '📘' }] : []),
    { to: '/admin/mocks', label: 'Mocklar', icon: '📝' },
    { to: '/admin/activity', label: 'Faollar jadvali', icon: '🏆' },
    { to: '/admin/settings', label: 'Sozlamalar', icon: '⚙️' },
  ];
  return (
    <Layout brand="Muhandislik maktabi" roleLabel={roleLabel} user={user} nav={nav} onLogout={onLogout} chat={isDev ? { role: 'developer', user } : null}>
      <Routes>
        <Route index element={<StudentsPage meta={meta} />} />
        <Route path="admins" element={<AdminsPage me={user} />} />
        <Route path="teachers" element={<TeachersPage meta={meta} />} />
        <Route path="attendance" element={<AttendanceAdminPage meta={meta} />} />
        <Route path="class-teachers" element={<ClassTeachersPage />} />
        <Route path="contest" element={<ContestAdminPage meta={meta} />} />
        <Route path="bsb" element={<ResultsPage kind="bsb" />} />
        <Route path="chsb" element={<ResultsPage kind="chsb" />} />
        <Route path="chsb-tests" element={<ChsbTestsAdminPage meta={meta} />} />
        <Route path="notifications" element={<AdminNotificationsPage meta={meta} user={user} />} />
        {isDev && <Route path="prep" element={<PrepAdminPage />} />}
        <Route path="mocks" element={<MocksPage meta={meta} />} />
        <Route path="activity" element={<ActivityAdminPage />} />
        <Route path="settings" element={<SettingsPage meta={meta} />} />
      </Routes>
    </Layout>
  );
}
