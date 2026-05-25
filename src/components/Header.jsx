import React, { useState } from 'react';
import { ProfileDropdown } from './ProfileDropdown';
import { NAV_ITEMS } from '../config/navigation';

export const Header = ({ currentView, onViewChange }) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  return (
    <header>
      <div className="header-inner">
        <div className="brand-area" style={{ display: 'flex', alignItems: 'center' }}>
          <img src="/logo.png" alt="Claritech Logo" className="brand-logo-img" style={{ transform: 'translateY(0px)' }} />
          <div className="brand-text" style={{ transform: 'translateY(9px)' }}>
            <span className="brand-rest">LARITECH</span>
          </div>
        </div>

        <nav className="nav-links">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              className={currentView === item.id ? 'active' : ''}
              onClick={() => onViewChange(item.id)}
            >
              <span className="material-symbols-outlined nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
            </button>
          ))}
        </nav >

        <div
          className="user-profile"
          onMouseEnter={() => setIsDropdownOpen(true)}
          onMouseLeave={() => setIsDropdownOpen(false)}
        >
          <div className="user-info" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span className="material-symbols-outlined nav-icon" style={{ fontSize: '20px', color: 'var(--primary-blue)', cursor: 'pointer' }}>
              account_circle
            </span>
            <div className="user-details" style={{ transform: 'translateY(2px)' }}>
              <span className="user-name">Anna D.</span>
            </div>
          </div>

          {isDropdownOpen && (
            <ProfileDropdown onClose={() => setIsDropdownOpen(false)} />
          )}
        </div>
      </div>
    </header>
  );
};
