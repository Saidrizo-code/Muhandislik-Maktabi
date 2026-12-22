import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

const ROLE_LABEL = { student: "O'quvchi", teacher: 'Ustoz', admin: 'Admin' };

export default function ChatPanel({ role, user }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef(null);

  const load = useCallback(() => {
    api('/chat').then(setMessages).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    try {
      await api('/chat', { method: 'POST', body: { role, authorId: user.id, text } });
      setText('');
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
          <h1>Umumiy chat</h1>
          <p className="muted">Barcha o'quvchilar, ustozlar va admin uchun umumiy suhbat.</p>
        </div>
      </div>
      <div className="card chat-card">
        <div className="chat-list">
          {messages.length === 0 && <div className="empty">Hozircha xabar yo'q. Birinchi xabarni yozing.</div>}
          {messages.map((m) => (
            <div key={m.id} className={'chat-msg' + (m.role === role && m.authorId === user.id ? ' mine' : '')}>
              <div className="chat-meta">
                <b>{m.name}</b>{' '}
                <span className={'tag' + (m.role === 'admin' ? ' red' : m.role === 'teacher' ? ' blue' : '')}>
                  {ROLE_LABEL[m.role] || m.role}
                </span>{' '}
                <span className="muted small">{new Date(m.createdAt).toLocaleString('uz-UZ')}</span>
              </div>
              <div className="chat-text">{m.text}</div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
        {error && <div className="alert error">{error}</div>}
        <form className="chat-form" onSubmit={send}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Xabar yozing..." maxLength={2000} />
          <button className="btn primary" disabled={busy || !text.trim()}>Yuborish</button>
        </form>
      </div>
    </>
  );
}
