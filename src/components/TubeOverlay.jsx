import React from 'react';

export const TubeOverlay = ({ active }) => {
  return (
    <div id="tube-overlay" className={active ? 'active' : ''}>
      <div className="tube-carousel">
        <div className="tube-wrap">
          <svg width="28" height="72" viewBox="0 0 28 72" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="5" y="2" width="18" height="54" rx="2" fill="none" stroke="#C8CACE" strokeWidth="2" />
            <path d="M5 56 Q14 52 23 56 L23 66 Q23 70 14 70 Q5 70 5 66 Z" fill="none" stroke="#C8CACE" strokeWidth="2" />
            <rect x="3" y="1" width="22" height="7" rx="2" fill="none" stroke="#C8CACE" strokeWidth="1.5" />
            <rect className="tube-liquid-1" x="7" y="34" width="14" height="22" rx="0" fill="rgba(62,106,225,0.25)" />
            <path className="tube-liquid-1" d="M7 34 Q14 31 21 34" stroke="rgba(62,106,225,0.6)" strokeWidth="1" fill="none" />
          </svg>
        </div>
        <div className="tube-wrap">
          <svg width="28" height="72" viewBox="0 0 28 72" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="5" y="2" width="18" height="54" rx="2" fill="none" stroke="#C8CACE" strokeWidth="2" />
            <path d="M5 56 Q14 52 23 56 L23 66 Q23 70 14 70 Q5 70 5 66 Z" fill="none" stroke="#C8CACE" strokeWidth="2" />
            <rect x="3" y="1" width="22" height="7" rx="2" fill="none" stroke="#C8CACE" strokeWidth="1.5" />
            <rect className="tube-liquid-2" x="7" y="26" width="14" height="30" rx="0" fill="rgba(62,106,225,0.22)" />
            <path className="tube-liquid-2" d="M7 26 Q14 23 21 26" stroke="rgba(62,106,225,0.55)" strokeWidth="1" fill="none" />
          </svg>
        </div>
        <div className="tube-wrap">
          <svg width="28" height="72" viewBox="0 0 28 72" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="5" y="2" width="18" height="54" rx="2" fill="none" stroke="#C8CACE" strokeWidth="2" />
            <path d="M5 56 Q14 52 23 56 L23 66 Q23 70 14 70 Q5 70 5 66 Z" fill="none" stroke="#C8CACE" strokeWidth="2" />
            <rect x="3" y="1" width="22" height="7" rx="2" fill="none" stroke="#C8CACE" strokeWidth="1.5" />
            <rect className="tube-liquid-3" x="7" y="40" width="14" height="16" rx="0" fill="rgba(62,106,225,0.2)" />
            <path className="tube-liquid-3" d="M7 40 Q14 37 21 40" stroke="rgba(62,106,225,0.5)" strokeWidth="1" fill="none" />
          </svg>
        </div>
      </div>
      <div className="tube-label">Calculando con Agentes de IA esto puede demorar un momento...</div>
    </div>
  );
};
