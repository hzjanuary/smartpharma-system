import React, { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import './App.css';

const DEMO = import.meta.env.MODE === 'demo';
const Login = DEMO ? null : lazy(() => import('./pages/Login'));
import { getSessionUser } from './utils/session';

const AdminWorkspace = DEMO ? null : lazy(() => import('./pages/AdminWorkspace'));
const StaffWorkspace = lazy(() => import('./pages/StaffWorkspace'));

const RoleProtectedRoute = ({ role, element }) => {
  const user = getSessionUser();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== role) {
    const redirect = user.role === 'admin' ? '/admin' : '/staff';
    return <Navigate to={redirect} replace />;
  }

  return element;
};

const RootRedirect = () => {
  const user = getSessionUser();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'admin' ? '/admin' : '/staff'} replace />;
};

function App() {
  return (
    <Router>
      <Suspense fallback={<main className="app-loading" role="status">Đang tải bảng điều khiển…</main>}>
        {DEMO ? (
          <StaffWorkspace />
        ) : (
        <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Navigate to="/login" replace />} />
        <Route path="/dashboard" element={<Navigate to="/staff" replace />} />
        <Route path="/qlhh" element={<Navigate to="/admin" replace />} />
        <Route path="/admin" element={<RoleProtectedRoute role="admin" element={<AdminWorkspace />} />} />
        <Route path="/staff" element={<RoleProtectedRoute role="staff" element={<StaffWorkspace />} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        )}
      </Suspense>
    </Router>
  );
}

export default App;
