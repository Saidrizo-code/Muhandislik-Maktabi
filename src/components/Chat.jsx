import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

const ROLE_LABEL = { student: "O'quvchi", teacher: 'Ustoz', admin: 'Admin', developer: 'Dasturchi' };

export default function ChatPanel({ role, user, onClose }) {
  const isDev = role === 'developer';
  const [messages, setMessages] = useState([]);
  const [blocked, setBlocked] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef(null);

  const load = useCallback(() => {
    api('/chat').then(setMessages).catch((e) => setError(e.message));
    if (isDev) api('/chat/blocked').then(setBlocked).catch(() => {});
  }, [isDev]);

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

  const isBlocked = (m) => blocked.some((b) => b.key === `${m.role}:${m.authorId}`);

  const block = async (m) => {
    if (!confirm(`${m.name} ni umumiy chatda bloklaymizmi? U xabar yozolmaydi.`)) return;
    try {
      const res = await api('/chat/block', { method: 'POST', body: { role: m.role, id: m.authorId, name: m.name } });
      setBlocked(res);
    } catch (err) {
      setError(err.message);
    }
  };

  const unblock = async (key) => {
    try {
      const res = await api('/chat/unblock', { method: 'POST', body: { key } });
      setBlocked(res);
    } catch (err) {
      setError(err.message);
    }
  };

  const removeMsg = async (m) => {
    if (!confirm("Xabarni o'chiramizmi?")) return;
    try {
      await api(`/chat/${m.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className={'chat-card' + (onClose ? ' in-window' : ' card')}>
      {onClose ? (
        <div className="chat-head">
          <b>💬 Umumiy chat</b>
          <button className="icon-btn" onClick={onClose} title="Yopish">✕</button>
        </div>
      ) : (
        <div className="page-head">
          <div>
            <h1>Umumiy chat</h1>
            <p className="muted">Dasturchilar uchun umumiy suhbat.</p>
          </div>
        </div>
      )}
      {!onClose && (
        <p className="muted small" style={{ marginBottom: 10 }}>
          Yomon xabar yozgan foydalanuvchini bloklang. Bloklangan kishi boshqa xabar yozolmaydi.
        </p>
      )}
      {isDev && blocked.length > 0 && (
        <div className="chat-blocked">
          <span className="muted small">Bloklanganlar:</span>
          {blocked.map((b) => (
            <span key={b.key} className="tag red">
              {b.name || `${ROLE_LABEL[b.role] || b.role}`}{' '}
              <button className="link-btn" onClick={() => unblock(b.key)}>Blokdan chiqarish</button>
            </span>
          ))}
        </div>
      )}
      <div className="chat-list">
        {messages.length === 0 && <div className="empty">Hozircha xabar yo'q. Birinchi xabarni yozing.</div>}
        {messages.map((m) => (
          <div key={m.id} className={'chat-msg' + (m.role === role && m.authorId === user.id ? ' mine' : '')}>
            <div className="chat-meta">
              <b>{m.name}</b>{' '}
              <span className={'tag' + (m.role === 'developer' ? ' green' : m.role === 'admin' ? ' red' : m.role === 'teacher' ? ' blue' : '')}>
                {ROLE_LABEL[m.role] || m.role}
              </span>{' '}
              <span className="muted small">{new Date(m.createdAt).toLocaleString('uz-UZ')}</span>
              {isDev && m.role !== 'developer' && (
                <>
                  {isBlocked(m) ? (
                    <span className="tag red">Bloklangan</span>
                  ) : (
                    <button className="btn danger small" onClick={() => block(m)}>Bloklash</button>
                  )}
                </>
              )}
              {isDev && (
                <button className="btn ghost small" onClick={() => removeMsg(m)} title="Xabarni o'chirish">🗑</button>
              )}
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
  );
}
