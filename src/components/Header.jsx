import { useState } from 'react';
import { ProfileDropdown } from './ProfileDropdown';

import { useAuth } from '../context/AuthContext';

const CATEGORIES = [
  {
    id: 'operacion',
    label: 'Operación',
    icon: 'tune',
    itemIds: ['manual', 'inteligente', 'diagnosticos', 'croquis']
  },
  {
    id: 'analisis',
    label: 'Análisis',
    icon: 'analytics',
    itemIds: ['historial', 'incidencias', 'impacto']
  },
  {
    id: 'gestion',
    label: 'Gestión',
    icon: 'admin_panel_settings',
    itemIds: ['lineas', 'usuarios', 'auditoria']
  }
];

export const Header = ({ currentView, onViewChange, onReportIncident, navItems = [] }) => {
  // eslint-disable-next-line no-unused-vars
  const { user, logout } = useAuth();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  const categoriesWithItems = CATEGORIES.map(category => {
    const items = category.itemIds
      .map(id => navItems.find(item => item.id === id))
      .filter(Boolean);
    return { ...category, items };
  }).filter(category => category.items.length > 0);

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
          {categoriesWithItems.map((cat) => {
            const hasActiveChild = cat.items.some(item => item.id === currentView);
            return (
              <div key={cat.id} className={`category-dropdown ${hasActiveChild ? 'active' : ''}`}>
                <button className="category-btn">
                  <span className="material-symbols-outlined nav-icon">{cat.icon}</span>
                  <span className="nav-label">{cat.label}</span>
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }}>expand_more</span>
                </button>
                <div className="category-dropdown-menu">
                  {cat.items.map((item) => {
                    const isItemActive = currentView === item.id;
                    return (
                      <button
                        key={item.id}
                        className={`category-dropdown-item ${isItemActive ? 'active' : ''}`}
                        onClick={() => onViewChange(item.id)}
                      >
                        <span className="material-symbols-outlined nav-icon">{item.icon}</span>
                        <span>{item.label}</span>
                        {isItemActive && (
                          <span className="material-symbols-outlined" style={{ fontSize: 16, marginLeft: 'auto', color: 'var(--primary-blue)' }}>
                            check
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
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
