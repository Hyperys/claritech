import React, { useState } from 'react';
import { ProfileDropdown } from './ProfileDropdown';

import { useAuth } from '../context/AuthContext';

export const Header = ({ currentView, onViewChange, onReportIncident, navItems = [] }) => {
  const { user, logout } = useAuth();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  return (
    <header>
      <div className="header-inner">
        <div className="brand-area" style={{ display: 'flex', alignItems: 'center' }}>
          <img src="/ORIONLOGOLIGTHMODE.png" alt="Claritech Logo" className="brand-logo-img light-mode-logo" style={{ transform: 'translateY(0px)' }} />
          <img src="/ORIONLOGODARKMODE.png" alt="Claritech Logo" className="brand-logo-img dark-mode-logo" style={{ transform: 'translateY(0px)' }} />
          <div className="brand-text" style={{ transform: 'translateY(9px)' }}>
          </div>
        </div>

        <nav className="nav-links">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={currentView === item.id ? 'active' : ''}
              onClick={() => onViewChange(item.id)}
            >
              <span className="material-symbols-outlined nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
            </button>
          ))}
        </nav>

        <div
          className="user-profile"
          onMouseEnter={() => setIsDropdownOpen(true)}
          onMouseLeave={() => setIsDropdownOpen(false)}
        >
          <div className="user-info" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span className="material-symbols-outlined nav-icon" style={{ fontSize: '20px', cursor: 'pointer' }}>
              account_circle
            </span>
            <div className="user-details" style={{ transform: 'translateY(2px)' }}>
              <span className="user-name">{user?.name?.split(' ')[0] || user?.username || 'Usuario'}</span>
            </div>
          </div>

          {isDropdownOpen && (
            <ProfileDropdown onClose={() => setIsDropdownOpen(false)} onReportIncident={onReportIncident} />
          )}
        </div>
      </div>
    </header>
  );
};
