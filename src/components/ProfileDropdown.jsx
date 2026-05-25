import React from 'react';

export const ProfileDropdown = ({ onClose, style }) => {
  return (
    <div className="profile-dropdown" style={style}>

      <div className="dropdown-menu">
        <button className="dropdown-item" onClick={onClose}>Perfil</button>
        <button className="dropdown-item" onClick={onClose}>Reportar un error</button>
        <button className="dropdown-item" onClick={onClose}>Modo oscuro</button>
        <div className="dropdown-divider"></div>
        <button className="dropdown-item danger" onClick={onClose}>Cerrar sesión</button>
      </div>
    </div>
  );
};
