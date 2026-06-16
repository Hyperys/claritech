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

export const BottomNav = ({ currentView, onViewChange, onReportIncident, navItems = [] }) => {
  // eslint-disable-next-line no-unused-vars
  const { user, logout } = useAuth();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [openCategory, setOpenCategory] = useState(null);

  const handleProfileClick = () => {
    setIsProfileOpen(!isProfileOpen);
    setOpenCategory(null);
  };

  const categoriesWithItems = CATEGORIES.map(category => {
    const items = category.itemIds
      .map(id => navItems.find(item => item.id === id))
      .filter(Boolean);
    return { ...category, items };
  }).filter(category => category.items.length > 0);

  return (
    <div className="bottom-nav-container">
      {/* ProfileDropdown positioning above BottomNav */}
      {isProfileOpen && (
        <ProfileDropdown 
          onClose={() => setIsProfileOpen(false)} 
          onReportIncident={onReportIncident}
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
          {categoriesWithItems.map((cat) => {
            const hasActiveChild = cat.items.some(item => item.id === currentView);
            const isOpen = openCategory === cat.id;
            return (
              <div key={cat.id} className="bottom-nav-category-container">
                <div className={`bottom-nav-popover ${isOpen ? 'active' : ''}`}>
                  {cat.items.map((item) => {
                    const isItemActive = currentView === item.id;
                    return (
                      <button
                        key={item.id}
                        className={`bottom-nav-popover-item ${isItemActive ? 'active' : ''}`}
                        onClick={() => {
                          onViewChange(item.id);
                          setOpenCategory(null);
                          setIsProfileOpen(false);
                        }}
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

                <button
                  className={`pill-segment ${hasActiveChild || isOpen ? 'active' : ''}`}
                  onClick={() => {
                    setOpenCategory(isOpen ? null : cat.id);
                    setIsProfileOpen(false);
                  }}
                >
                  <span className="material-symbols-outlined nav-icon">{cat.icon}</span>
                  <span className="nav-label">{cat.label}</span>
                </button>
              </div>
            );
          })}
        </div>

        {/* CAPA 3 — Círculo flotante Perfil */}
        <button 
          className={`bottom-nav-profile-btn ${isProfileOpen ? 'active' : ''}`}
          onClick={handleProfileClick}
          aria-label="Perfil"
        >
          <span className="material-symbols-outlined" style={{ fontSize: '28px', color: 'var(--text-primary)' }}>
            account_circle
          </span>
        </button>
      </div>
    </div>
  );
};
