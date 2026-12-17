import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import FaceCapture from '../components/FaceCapture.jsx';

function getTheme() {
  try {
    return localStorage.getItem('mm_theme') || 'light';
  } catch {
    return 'light';
  }
}

export default function Login({ onLogin }) {
  const [tab, setTab] = useState('password');
  const [role, setRole] = useState('auto');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loginVideo, setLoginVideo] = useState('');
  const [theme, setTheme] = useState(getTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('mm_theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    api('/settings').then((s) => setLoginVideo(s.loginVideo || '')).catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api('/login', { method: 'POST', body: { login, password, role: role === 'auto' ? undefined : role } });
      onLogin(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const faceLogin = async (descriptor) => {
    setError('');
    try {
      const res = await api('/face-login', { method: 'POST', body: { descriptor } });
      // Face ID faqat platformaga kiritadi. Telegramga va Davomatga hech narsa yuborilmaydi.
      onLogin(res);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  return (
    <div className="login-page">
      <div className="login-hero">
        {loginVideo ? (
          <video className="login-video" src={loginVideo} autoPlay muted loop playsInline />
        ) : null}
        <div className="login-hero-content">
          <div className="hero-badge">
            <img src="/logo.jpg" alt="Muhandislik maktabi" />
          </div>
          <h1>Muhandislik maktabi</h1>
          <p>O'quvchilar uchun yagona platforma: baholar, uy ishlari, mocklar, BSB/CHSB tayyorgarligi va AI yordamchi tekshiruv.</p>
          <ul>
            <li>Yuz orqali kirish (Face ID)</li>
            <li>Gemini AI uy ishini tekshiradi</li>
            <li>Faollar jadvali va sertifikatlar</li>
          </ul>
        </div>
      </div>
      <div className="login-panel">
        <button className="btn ghost login-theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? '☀️ Kunduzgi rejim' : '🌙 Tungi rejim'}
        </button>
        <div className="login-card">
          <h2>Platformaga kirish</h2>
          <div className="tabs">
            <button className={tab === 'password' ? 'active' : ''} onClick={() => { setTab('password'); setError(''); }}>
              Login va parol
            </button>
            <button className={tab === 'face' ? 'active' : ''} onClick={() => { setTab('face'); setError(''); }}>
              Face ID
            </button>
          </div>

          {tab === 'password' ? (
            <form onSubmit={submit} className="form">
              <label>
                Kim sifatida kirish
                <select value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="auto">Avtomatik aniqlash</option>
                  <option value="student">O'quvchi</option>
                  <option value="teacher">Ustoz</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
              <label>
                Login
                <input value={login} onChange={(e) => setLogin(e.target.value)} placeholder="Masalan: 7.01-01" autoComplete="username" />
              </label>
              <label>
                Parol
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Parol" autoComplete="current-password" />
              </label>
              {error && <div className="alert error">{error}</div>}
              <button className="btn primary full" disabled={loading}>{loading ? 'Kirilmoqda...' : 'Kirish'}</button>
            </form>
          ) : (
            <div className="form">
              <p className="muted small">Yuzingizni kameraga qarating. Face ID avval ro'yxatga olingan bo'lishi kerak (profil bo'limida).</p>
              <FaceCapture onScan={faceLogin} buttonLabel="Face ID bilan kirish" />
              {error && <div className="alert error">{error}</div>}
            </div>
          )}

          <div className="login-hint">
            <b>Demo:</b> admin / admin123 &nbsp;•&nbsp; ustoz / 12345 &nbsp;•&nbsp; 7.01-01 / 12345
          </div>
        </div>
      </div>
    </div>
  );
}
