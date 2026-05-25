import React, { useState } from 'react';
import { ProfileDropdown } from './ProfileDropdown';
import { NAV_ITEMS } from '../config/navigation';

export const BottomNav = ({ currentView, onViewChange }) => {
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const handleProfileClick = () => {
    setIsProfileOpen(!isProfileOpen);
  };

  return (
    <div className="bottom-nav-container">
      {/* ProfileDropdown positioning above BottomNav */}
      {isProfileOpen && (
        <ProfileDropdown 
          onClose={() => setIsProfileOpen(false)} 
          style={{ 
            position: 'absolute', 
            bottom: '60px', 
            right: 0, 
            top: 'auto',
            zIndex: 1000 
          }} 
        />
      )}

      {/* CAPA 1 — Pill glass exterior */}
      <div className="bottom-nav-glass">
        {/* CAPA 2 — Pill blanco sólido (botones de navegación) */}
        <div className="bottom-nav-white-pill">
          {NAV_ITEMS.map((item) => {
            const isActive = currentView === item.id;
            return (
              <button
                key={item.id}
                className={`pill-segment ${isActive ? 'active' : ''}`}
                onClick={() => {
                  onViewChange(item.id);
                  setIsProfileOpen(false);
                }}
              >
                <span className="material-symbols-outlined nav-icon">{item.icon}</span>
                {isActive && <span className="nav-label">{item.label}</span>}
              </button>
            );
          })}
        </div>

        {/* CAPA 3 — Círculo flotante Perfil */}
        <button 
          className={`bottom-nav-profile-btn ${isProfileOpen ? 'active' : ''}`}
          onClick={handleProfileClick}
          aria-label="Perfil"
        >
          <span className="material-symbols-outlined" style={{ fontSize: '28px', color: '#374151' }}>
            account_circle
          </span>
        </button>
      </div>
    </div>
  );
};
