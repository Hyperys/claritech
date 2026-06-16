import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'claritech-dark-mode';

function getInitialState() {
  if (typeof window === 'undefined') return false;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null) return saved === 'true';
  // eslint-disable-next-line no-empty
  } catch {}
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export const DarkModeToggle = ({ compact }) => {
  const [dark, setDark] = useState(getInitialState);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    // eslint-disable-next-line no-empty
    try { localStorage.setItem(STORAGE_KEY, String(dark)); } catch {}
  }, [dark]);

  const toggle = useCallback(() => setDark(prev => !prev), []);

  /* ── Compacto: fila dentro del dropdown de perfil (PC) ── */
  if (compact) {
    return (
      <button className="dropdown-item" onClick={toggle}>
        <span className="material-symbols-outlined" style={{ fontSize: 16, marginRight: 8, verticalAlign: 'middle' }}>
          {dark ? 'light_mode' : 'dark_mode'}
        </span>
        {dark ? 'Modo claro' : 'Modo oscuro'}
      </button>
    );
  }

  /* ── Slider tipo switch para móvil ── */
  return (
    <button
      className="mobile-dark-toggle-btn"
      onClick={toggle}
      aria-label={dark ? 'Modo claro' : 'Modo oscuro'}
    >
      <span className="material-symbols-outlined">
        {dark ? 'light_mode' : 'dark_mode'}
      </span>
      <span className="mobile-dark-toggle-label">
        {dark ? 'Claro' : 'Oscuro'}
      </span>
    </button>
  );
};
