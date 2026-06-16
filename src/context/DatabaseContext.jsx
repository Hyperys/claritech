/**
 * CLARITECH — Database React Context
 *
 * Provides DB ready state and all query functions to the component tree.
 * Wrap <App> with <DatabaseProvider> in main.jsx.
 *
 * Usage in any component:
 *   const { ready, db } = useDatabase();
 */

import { createContext, useContext, useEffect, useState } from 'react';
import { initDB } from '../db/database';

const DatabaseContext = createContext(null);

export function DatabaseProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    initDB()
      .then(() => setReady(true))
      .catch((err) => {
        console.error('[Claritech DB] Init failed:', err);
        setError(err.message);
      });
  }, []);

  if (error) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100vh', flexDirection: 'column', gap: '12px',
        fontFamily: 'Inter, sans-serif', color: '#DC2626'
      }}>
        <span className="material-symbols-outlined" style={{ fontSize: '48px' }}>error</span>
        <p style={{ fontWeight: 600 }}>Error al inicializar la base de datos</p>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{error}</p>
      </div>
    );
  }

  if (!ready) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100vh', flexDirection: 'column', gap: '16px',
        fontFamily: 'Inter, sans-serif', color: '#4A6B7C'
      }}>
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
          style={{ animation: 'spin 1s linear infinite' }}>
          <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
        </svg>
        <p style={{ fontSize: '14px', fontWeight: 500 }}>Inicializando base de datos…</p>
        <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
      </div>
    );
  }

  return (
    <DatabaseContext.Provider value={{ ready }}>
      {children}
    </DatabaseContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useDatabase() {
  const ctx = useContext(DatabaseContext);
  if (!ctx) throw new Error('useDatabase must be used within <DatabaseProvider>');
  return ctx;
}
