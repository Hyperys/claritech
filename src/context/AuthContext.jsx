import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';

const AuthContext = createContext(null);

const SESSION_TIMEOUT_MS = 60 * 60 * 1000; // 1 hora (configuración aprobada)

export function AuthProvider({ children }) {
  const [user, setUser]   = useState(null);
  const [token, setToken] = useState(null);
  const [ready, setReady] = useState(false);
  const inactivityTimer   = useRef(null);

  // ── Restore session from localStorage ──────────────────────────────
  useEffect(() => {
    const savedToken = localStorage.getItem('claritech_token');
    const savedUser  = localStorage.getItem('claritech_user');
    if (savedToken && savedUser) {
      try {
        setToken(savedToken);
        setUser(JSON.parse(savedUser));
        resetInactivityTimer();
      } catch {
        localStorage.removeItem('claritech_token');
        localStorage.removeItem('claritech_user');
      }
    }
    setReady(true);
  }, []);

  // ── Inactivity timeout ──────────────────────────────────────────────
  const logout = useCallback(() => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('claritech_token');
    localStorage.removeItem('claritech_user');
    if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
  }, []);

  const resetInactivityTimer = useCallback(() => {
    if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
    inactivityTimer.current = setTimeout(() => {
      logout();
      alert('Tu sesión ha expirado por inactividad. Por favor inicia sesión nuevamente.');
    }, SESSION_TIMEOUT_MS);
  }, [logout]);

  // Reset timer on user activity
  useEffect(() => {
    if (!user) return;
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    const handleActivity = () => resetInactivityTimer();
    events.forEach(e => window.addEventListener(e, handleActivity));
    return () => events.forEach(e => window.removeEventListener(e, handleActivity));
  }, [user, resetInactivityTimer]);

  // ── Login ───────────────────────────────────────────────────────────
  const login = useCallback(async (username, password) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Error al iniciar sesión');

    const { token: newToken, user: newUser } = data;
    setToken(newToken);
    setUser(newUser);
    localStorage.setItem('claritech_token', newToken);
    localStorage.setItem('claritech_user', JSON.stringify(newUser));
    resetInactivityTimer();
    return newUser;
  }, [resetInactivityTimer]);

  // ── Authenticated fetch helper ──────────────────────────────────────
  const authFetch = useCallback(async (url, options = {}) => {
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(url, { ...options, headers });

    if (res.status === 401) {
      logout();
      throw new Error('Sesión expirada');
    }
    return res;
  }, [token, logout]);

  if (!ready) return null;

  return (
    <AuthContext.Provider value={{ user, token, login, logout, authFetch, ready }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>');
  return ctx;
}
