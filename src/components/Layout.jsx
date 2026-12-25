import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import ChatPanel from './Chat.jsx';

function getTheme() {
  try {
    return localStorage.getItem('mm_theme') || 'light';
  } catch {
    return 'light';
  }
}

export default function Layout({ brand, roleLabel, user, nav, onLogout, chat, children }) {
  const [theme, setTheme] = useState(getTheme);
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('mm_theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  return (
    <div className="app-shell">
      <aside className="sidebar no-print">
        <div className="brand">
          <div className="brand-logo">
            <img src="/logo.jpg" alt="Muhandislik maktabi" />
          </div>
          <div>
            <div className="brand-name">{brand}</div>
            <div className="brand-sub">{roleLabel}</div>
          </div>
        </div>
        <nav className="nav">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
              {item.badge > 0 && <span className="nav-badge">{item.badge}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="avatar">{(user.firstName || '?')[0]}{(user.lastName || '')[0] || ''}</div>
            <div>
              <div className="user-name">{user.firstName} {user.lastName}</div>
              <div className="user-sub">{user.groups?.length ? user.groups.join(', ') : user.group ? `${user.group} guruhi` : user.login}</div>
            </div>
          </div>
          <button className="btn ghost full theme-toggle" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? '☀️ Kunduzgi rejim' : '🌙 Tungi rejim'}
          </button>
          <button className="btn ghost full" onClick={onLogout}>Chiqish</button>
        </div>
      </aside>
      <main className="main">{children}</main>
      {chat && (
        <>
          <button className="chat-fab" onClick={() => setChatOpen((o) => !o)}>💬 Chat</button>
          {chatOpen && (
            <div className="chat-window">
              <ChatPanel role={chat.role} user={chat.user} onClose={() => setChatOpen(false)} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
