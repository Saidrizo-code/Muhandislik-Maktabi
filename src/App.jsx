import { useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { getSession, setSession } from './lib/api.js';
import Login from './pages/Login.jsx';
import StudentApp from './pages/StudentApp.jsx';
import AdminApp from './pages/AdminApp.jsx';
import TeacherApp from './pages/TeacherApp.jsx';

export default function App() {
  const [session, setSess] = useState(getSession());
  const navigate = useNavigate();

  const login = (res) => {
    setSession(res);
    setSess(res);
    navigate('/' + res.role, { replace: true });
  };

  const logout = () => {
    setSession(null);
    setSess(null);
    navigate('/login', { replace: true });
  };

  if (!session) {
    return (
      <Routes>
        <Route path="/login" element={<Login onLogin={login} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  const refreshUser = (user) => {
    const next = { role: session.role, user };
    setSession(next);
    setSess(next);
  };

  return (
    <Routes>
      {session.role === 'student' && (
        <>
          <Route path="/student/*" element={<StudentApp session={session} onLogout={logout} onUserUpdate={refreshUser} />} />
          <Route path="*" element={<Navigate to="/student" replace />} />
        </>
      )}
      {session.role === 'teacher' && (
        <>
          <Route path="/teacher/*" element={<TeacherApp session={session} onLogout={logout} />} />
          <Route path="*" element={<Navigate to="/teacher" replace />} />
        </>
      )}
      {session.role === 'admin' && (
        <>
          <Route path="/admin/*" element={<AdminApp session={session} onLogout={logout} />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </>
      )}
      {session.role === 'developer' && (
        <>
          <Route path="/developer/*" element={<AdminApp session={session} onLogout={logout} />} />
          <Route path="*" element={<Navigate to="/developer" replace />} />
        </>
      )}
    </Routes>
  );
}
