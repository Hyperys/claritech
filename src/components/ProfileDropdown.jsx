import React from 'react';
import { useAuth } from '../context/AuthContext';
import { DarkModeToggle } from './DarkModeToggle';

const ROLE_LABELS = {
  operativo: 'Operativo',
  administrativo: 'Administrativo',
  gerente: 'Gerente',
  superusuario: 'Superusuario Claritech',
};

export const ProfileDropdown = ({ onClose, onReportIncident, style }) => {
  const { user, logout } = useAuth();

  const handleLogout = () => {
    onClose?.();
    logout();
  };

  return (
    <div className="profile-dropdown" style={style}>
      <div className="dropdown-menu">
        {/* User info header */}
        {user && (
          <div style={{
            padding: '10px 14px 10px',
            borderBottom: '1px solid var(--border-soft)',
            marginBottom: 4,
          }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{user.name}</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>@{user.username}</div>
            <div style={{
              display: 'inline-block', marginTop: 5,
              fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.4px',
              background: 'var(--water-blue)', color: 'var(--primary-blue)', border: '1px solid var(--border-default)',
              borderRadius: 20, padding: '2px 8px',
            }}>
              {ROLE_LABELS[user.role] || user.role}
            </div>
          </div>
        )}

        <button className="dropdown-item" onClick={onClose}>
          <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 16, marginRight: 8, verticalAlign: 'middle' }}>person</span>
          Perfil
        </button>
        <button className="dropdown-item" onClick={onClose}>
          <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 16, marginRight: 8, verticalAlign: 'middle' }}>settings</span>
          Configuración
        </button>
        <DarkModeToggle compact />
        <button className="dropdown-item danger" onClick={() => { onClose?.(); onReportIncident?.(); }}
          style={{ color: 'var(--red-alert)' }}>
          <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 16, marginRight: 8, verticalAlign: 'middle', color: 'var(--red-alert)' }}>report</span>
          Reportar incidente
        </button>
        <div className="dropdown-divider"></div>
        <button className="dropdown-item danger" onClick={handleLogout}>
          <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 16, marginRight: 8, verticalAlign: 'middle' }}>logout</span>
          Cerrar sesión
        </button>
      </div>
    </div>
  );
};
