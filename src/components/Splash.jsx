import React, { useEffect, useState } from 'react';

export const Splash = () => {
  const [hiding, setHiding] = useState(false);
  const [removed, setRemoved] = useState(false);

  useEffect(() => {
    const hideTimer = setTimeout(() => {
      setHiding(true);
    }, 1450);

    const removeTimer = setTimeout(() => {
      setRemoved(true);
    }, 1750);

    return () => {
      clearTimeout(hideTimer);
      clearTimeout(removeTimer);
    };
  }, []);

  if (removed) return null;

  return (
    <>
      <div id="splash" className={hiding ? 'hiding' : ''} style={{ display: removed ? 'none' : 'flex' }}>
        <div id="splash-flask">
          <svg width="90" height="110" viewBox="0 0 90 110" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="33" y="4" width="24" height="36" rx="4" fill="none" stroke="#C8CACE" strokeWidth="2.5" />
            <rect x="29" y="2" width="32" height="8" rx="4" fill="none" stroke="#C8CACE" strokeWidth="2" />
            <path d="M33 40 L8 95 Q6 102 14 104 H76 Q84 102 82 95 L57 40 Z" fill="none" stroke="#C8CACE" strokeWidth="2.5" strokeLinejoin="round" />
            <path className="tube-liquid-1" d="M20 82 Q45 78 70 82 L76 95 Q80 101 75 103 H15 Q10 101 14 95 Z" fill="rgba(62,106,225,0.18)" stroke="none" />
            <path d="M20 82 Q45 77 70 82" stroke="rgba(62,106,225,0.5)" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            <line x1="60" y1="68" x2="68" y2="68" stroke="#D1D5DB" strokeWidth="1.5" />
            <line x1="57" y1="80" x2="67" y2="80" stroke="#D1D5DB" strokeWidth="1.5" />
          </svg>
        </div>
        <div id="splash-drop"></div>
      </div>
      <div id="splash-ripple" style={{ display: hiding ? 'none' : 'block' }}></div>
    </>
  );
};
