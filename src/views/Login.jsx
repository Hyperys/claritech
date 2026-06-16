import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

/* ── Water droplet SVG animation ── */
const DropletBg = () => (
  <svg viewBox="0 0 800 600" style={{
    position: 'absolute', inset: 0, width: '100%', height: '100%',
    opacity: 0.04, pointerEvents: 'none'
  }}>
    {[...Array(6)].map((_, i) => (
      <ellipse
        key={i}
        cx={100 + i * 130}
        cy={300}
        rx={60 + i * 10}
        ry={80 + i * 12}
        fill="#1B6CA8"
        style={{
          animation: `float ${3 + i * 0.4}s ease-in-out infinite alternate`,
          animationDelay: `${i * 0.3}s`
        }}
      />
    ))}
  </svg>
);

// eslint-disable-next-line no-unused-vars
const ROLE_LABELS = {
  operativo: 'Operativo',
  administrativo: 'Administrativo',
  gerente: 'Gerente',
  superusuario: 'Superusuario Claritech',
};

// eslint-disable-next-line no-unused-vars
const ROLE_COLORS = {
  operativo: '#1B6CA8',
  administrativo: '#0E9F6E',
  gerente: '#7E3AF2',
  superusuario: '#E3A008',
};

export function LoginView() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);
  const usernameRef = useRef(null);

  useEffect(() => { usernameRef.current?.focus(); }, []);

  const triggerShake = () => {
    setShake(true);
    setTimeout(() => setShake(false), 600);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Por favor completa todos los campos.');
      triggerShake();
      return;
    }
    setLoading(true);
    try {
      await login(username.trim(), password);
      // Redirect is handled by App.jsx based on user role in AuthContext
    } catch (err) {
      setError(err.message || 'Error al iniciar sesión');
      triggerShake();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh', background: 'var(--bg-body)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: "'Inter', sans-serif", position: 'relative', overflow: 'hidden'
    }}>
      <style>{`
        @keyframes float {
          from { transform: translateY(0px) scale(1); }
          to   { transform: translateY(-20px) scale(1.05); }
        }
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          20%, 60%  { transform: translateX(-8px); }
          40%, 80%  { transform: translateX(8px); }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes pulse-ring {
          0%   { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(27, 108, 168, 0.4); }
          70%  { transform: scale(1);    box-shadow: 0 0 0 10px rgba(27, 108, 168, 0); }
          100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(27, 108, 168, 0); }
        }
        .login-input:focus {
          outline: none;
          border-color: var(--primary-blue) !important;
          box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.15);
        }
        .login-input:hover { border-color: var(--water-blue-light); }
        .login-btn:disabled { opacity: 0.7; cursor: not-allowed; }
        .login-btn:not(:disabled):hover {
          filter: brightness(1.1);
          transform: translateY(-1px);
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.15);
        }
        .login-btn:not(:disabled):active { transform: translateY(0); }
        .eye-btn:hover { color: var(--primary-blue) !important; }
      `}</style>

      {/* Background blobs */}
      <div style={{
        position: 'absolute', top: -80, right: -80, width: 320, height: 320,
        borderRadius: '50%', background: 'rgba(27,108,168,0.06)'
      }} />
      <div style={{
        position: 'absolute', bottom: -60, left: -60, width: 240, height: 240,
        borderRadius: '50%', background: 'rgba(14,159,110,0.05)'
      }} />
      <DropletBg />

      {/* Login Card */}
      <div style={{
        width: '100%', maxWidth: 420,
        background: 'var(--bg-surface)',
        borderRadius: 20,
        boxShadow: 'var(--shadow-elevated)',
        padding: '44px 40px 40px',
        animation: shake ? undefined : 'fadeIn',
        animationName: shake ? 'shake' : 'fadeIn',
        animationDuration: shake ? '0.6s' : '0.5s',
        position: 'relative',
        zIndex: 10,
      }}>
        {/* Logo & Brand */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 36 }}>
          <div style={{
            width: 64, height: 64, borderRadius: 16,
            background: 'linear-gradient(135deg, #1B6CA8, #0E9F6E)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: 16,
            animation: 'pulse-ring 2.5s ease-in-out infinite',
          }}>
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
              <path d="M12 2C12 2 4 9 4 14C4 18.4 7.6 22 12 22C16.4 22 20 18.4 20 14C20 9 12 2 12 2Z"
                fill="white" opacity="0.9" />
              <path d="M12 6C12 6 7 11 7 14.5C7 17 9.2 19 12 19C14.8 19 17 17 17 14.5C17 11 12 6 12 6Z"
                fill="rgba(255,255,255,0.3)" />
            </svg>
          </div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.5px' }}>
            <span style={{ color: 'var(--primary-blue)' }}>O</span>rion
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '4px 0 0', letterSpacing: '0.2px' }}>
            Sistema de Monitoreo y Potabilización
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit}>
          {/* Username */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Usuario
            </label>
            <div style={{ position: 'relative' }}>
              <span style={{
                position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
                fontSize: 18, color: 'var(--text-secondary)', fontFamily: 'Material Symbols Outlined'
              }}>person</span>
              <input
                ref={usernameRef}
                type="text"
                id="login-username"
                value={username}
                onChange={e => { setUsername(e.target.value); setError(''); }}
                placeholder="nombre_de_usuario"
                autoComplete="username"
                className="login-input"
                style={{
                  width: '100%', boxSizing: 'border-box',
                  padding: '12px 14px 12px 40px',
                  border: '1.5px solid var(--border-default)', borderRadius: 10,
                  fontSize: 15, color: 'var(--text-primary)', background: 'var(--bg-input)',
                  transition: 'all 0.2s', fontFamily: 'inherit',
                }}
              />
            </div>
          </div>

          {/* Password */}
          <div style={{ marginBottom: 24 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Contraseña
            </label>
            <div style={{ position: 'relative' }}>
              <span style={{
                position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
                fontSize: 18, color: 'var(--text-secondary)', fontFamily: 'Material Symbols Outlined'
              }}>lock</span>
              <input
                id="login-password"
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={e => { setPassword(e.target.value); setError(''); }}
                placeholder="••••••••"
                autoComplete="current-password"
                className="login-input"
                style={{
                  width: '100%', boxSizing: 'border-box',
                  padding: '12px 40px 12px 40px',
                  border: '1.5px solid var(--border-default)', borderRadius: 10,
                  fontSize: 15, color: 'var(--text-primary)', background: 'var(--bg-input)',
                  transition: 'all 0.2s', fontFamily: 'inherit',
                }}
              />
              <button
                type="button"
                className="eye-btn"
                onClick={() => setShowPass(!showPass)}
                style={{
                  position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer',
                  fontSize: 18, color: 'var(--text-secondary)', padding: 0,
                  fontFamily: 'Material Symbols Outlined', transition: 'color 0.2s',
                }}
              >{showPass ? 'visibility_off' : 'visibility'}</button>
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div style={{
              background: '#FEF2F2', border: '1px solid #FCA5A5',
              borderRadius: 10, padding: '10px 14px', marginBottom: 20,
              display: 'flex', alignItems: 'flex-start', gap: 8,
            }}>
              <span style={{ fontFamily: 'Material Symbols Outlined', color: '#EF4444', fontSize: 18, flexShrink: 0 }}>error</span>
              <p style={{ fontSize: 13, color: '#991B1B', margin: 0, lineHeight: 1.5 }}>{error}</p>
            </div>
          )}

          {/* Submit */}
          <button
            id="login-submit"
            type="submit"
            disabled={loading}
            className="login-btn"
            style={{
              width: '100%', padding: '13px 0',
              background: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)', border: 'none', borderRadius: 10,
              fontSize: 15, fontWeight: 700, cursor: 'pointer',
              letterSpacing: '0.3px', transition: 'all 0.2s',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              fontFamily: 'inherit',
            }}
          >
            {loading
              ? <><span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 18, animation: 'float 1s linear infinite' }}>sync</span> Verificando...</>
              : <><span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 18 }}>login</span> INGRESAR</>
            }
          </button>
        </form>

        {/* Footer */}
        <div style={{ marginTop: 28, textAlign: 'center' }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: 'var(--bg-muted)', borderRadius: 20, padding: '6px 14px',
          }}>
          </div>
          <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 10 }}>
            Zona Sur de Tamaulipas · ORION
          </p>
        </div>
      </div>
    </div>
  );
}
