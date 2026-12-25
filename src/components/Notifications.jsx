import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const KIND_LABEL = { info: 'Oddiy', warning: 'Ogohlantirish', complaint: 'Shikoyat', suggestion: 'Taklif' };
const ROLE_LABEL = { student: "O'quvchi", teacher: 'Ustoz', admin: 'Admin', developer: 'Dasturchi' };

export function isRedNotification(n) {
  return n.kind === 'warning' || n.kind === 'complaint';
}

export function NotificationItem({ n, onDelete, adminView }) {
  const red = isRedNotification(n);
  const fromRoleLabel = n.fromRole === 'developer' ? (adminView ? 'Dasturchi' : 'Admin') : (ROLE_LABEL[n.fromRole] || n.fromRole);
  return (
    <div className={'card item notif' + (red ? ' red' : '')}>
      <div className="item-head">
        <div>
          <div className="item-title">
            <span className={`badge ${red ? 'bad' : 'info'}`}>{KIND_LABEL[n.kind] || n.kind}</span>{' '}
            {n.category === 'taklif' ? 'Taklifnoma' : 'Bildirishnoma'}
            {!n.read && <span className="tag blue"> Yangi</span>}
          </div>
          <div className="tags">
            <span className="tag">Kimdan: {n.fromName} ({fromRoleLabel})</span>
            {n.toName && n.toRole !== 'admin' && <span className="tag">Kimga: {n.toName}{n.group && n.toRole === 'student' ? ` (${n.group})` : ''}</span>}
            {n.toRole === 'admin' && <span className="tag">Kimga: Admin</span>}
            {n.category === 'taklif' && n.group && <span className="tag">{n.group}</span>}
            <span className="tag">{new Date(n.createdAt).toLocaleString('uz-UZ')}</span>
          </div>
          <p className="item-desc pre-line">{n.text}</p>
        </div>
        {onDelete && (
          <button className="btn danger small" onClick={() => onDelete(n)}>O'chirish</button>
        )}
      </div>
    </div>
  );
}

/* ---------------- O'quvchi: kelgan bildirishnomalar + adminga taklifnoma ---------------- */
export function StudentNotifications({ user }) {
  const [data, setData] = useState({ list: [], unread: 0 });
  const [kind, setKind] = useState('suggestion');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api(`/notifications?role=student&id=${encodeURIComponent(user.id)}`).then(setData).catch((e) => setError(e.message));
  }, [user.id]);

  useEffect(() => {
    api('/notifications/read', { method: 'POST', body: { role: 'student', id: user.id } })
      .catch(() => {})
      .finally(load);
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load, user.id]);

  const send = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!text.trim()) return setError('Xabar matnini yozing');
    setBusy(true);
    try {
      await api('/notifications', { method: 'POST', body: { fromRole: 'student', fromId: user.id, kind, text } });
      setText('');
      setMsg('Taklifnoma adminga yuborildi.');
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
          <p className="muted">Ustozlar va admin yuborgan xabarlar. Ogohlantirish va shikoyat qizil rangda ko'rinadi.</p>
        </div>
      </div>
      <div className="card">
        <h2>Adminga taklifnoma yuborish</h2>
        <p className="muted small">Taklifnoma faqat adminga boradi. "Shikoyat" ni tanlasangiz, admin panelida qizil rangda turadi.</p>
        <form className="form grid-form" onSubmit={send}>
          <label>Tur
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="suggestion">Taklif</option>
              <option value="complaint">Shikoyat</option>
            </select>
          </label>
          <label className="span-2">Xabar
            <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Taklif yoki shikoyatingizni yozing..." />
          </label>
          {error && <div className="alert error span-2">{error}</div>}
          {msg && <div className="alert ok span-2">{msg}</div>}
          <div className="span-2"><button className="btn primary" disabled={busy}>Yuborish</button></div>
        </form>
      </div>
      <h2 style={{ marginTop: 18 }}>Kelgan bildirishnomalar ({data.list.length})</h2>
      {data.list.length === 0 ? <div className="empty">Hozircha bildirishnoma yo'q.</div> : (
        <div className="item-list">
          {data.list.map((n) => <NotificationItem key={n.id} n={n} />)}
        </div>
      )}
    </>
  );
}

/* ---------------- Ustoz: kelgan bildirishnomalar + yozish (o'quvchi yoki adminga) ---------------- */
export function TeacherNotifications({ user, students = [], groups = [] }) {
  const [data, setData] = useState({ list: [], unread: 0 });
  const [toRole, setToRole] = useState('student');
  const [group, setGroup] = useState(groups[0] || '');
  const [studentId, setStudentId] = useState('');
  const [kind, setKind] = useState('info');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api(`/notifications?role=teacher&id=${encodeURIComponent(user.id)}`).then(setData).catch((e) => setError(e.message));
  }, [user.id]);

  useEffect(() => {
    api('/notifications/read', { method: 'POST', body: { role: 'teacher', id: user.id } })
      .catch(() => {})
      .finally(load);
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load, user.id]);

  const studentGroups = [...new Set(students.map((s) => s.group).filter(Boolean))];
  const activeGroup = studentGroups.includes(group) ? group : (studentGroups[0] || '');
  const groupStudents = students.filter((s) => s.group === activeGroup);

  const send = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!text.trim()) return setError('Xabar matnini yozing');
    if (toRole === 'student' && !studentId) return setError("Avval sinfni, keyin o'quvchini tanlang");
    setBusy(true);
    try {
      await api('/notifications', {
        method: 'POST',
        body: {
          fromRole: 'teacher',
          fromId: user.id,
          toRole,
          kind,
          group: toRole === 'student' ? activeGroup : '',
          studentId: toRole === 'student' ? studentId : '',
          text,
        },
      });
      setText('');
      setStudentId('');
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
          <p className="muted">Siz yuborgan va sizga kelgan bildirishnomalar. Ogohlantirish va shikoyat qizil rangda ko'rinadi.</p>
        </div>
      </div>
      <div className="card">
        <h2>Bildirishnoma yozish</h2>
        <form className="form grid-form" onSubmit={send}>
          <label>Kimga
            <select value={toRole} onChange={(e) => { setToRole(e.target.value); setStudentId(''); }}>
              <option value="student">O'quvchi</option>
              <option value="admin">Adminga</option>
            </select>
          </label>
          <label>Turi
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="info">Oddiy</option>
              <option value="warning">Ogohlantirish</option>
              <option value="complaint">Shikoyat</option>
            </select>
          </label>
          {toRole === 'student' && (
            <>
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
            </>
          )}
          <label className="span-2">Xabar
            <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Xabar matnini yozing..." />
          </label>
          {error && <div className="alert error span-2">{error}</div>}
          {msg && <div className="alert ok span-2">{msg}</div>}
          <div className="span-2"><button className="btn primary" disabled={busy}>Yuborish</button></div>
        </form>
      </div>
      <h2 style={{ marginTop: 18 }}>Sizga kelgan bildirishnomalar ({data.list.length})</h2>
      {data.list.length === 0 ? <div className="empty">Hozircha bildirishnoma yo'q.</div> : (
        <div className="item-list">
          {data.list.map((n) => <NotificationItem key={n.id} n={n} />)}
        </div>
      )}
    </>
  );
}
