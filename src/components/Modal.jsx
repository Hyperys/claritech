import React from 'react';

export const Modal = ({ active, onClose, onConfirm, data }) => {
  return (
    <div className={`modal-overlay ${active ? 'active' : ''}`} id="confirmModal">
      <div className="modal-content">
        <h3 className="modal-title">Confirmar Acción</h3>
        <div className="modal-data-row">
          <span className="modal-data-label">pH Registrado:</span>
          <span className="modal-data-value">{data.ph}</span>
        </div>
        <div className="modal-data-row">
          <span className="modal-data-label">Turbidez Registrada:</span>
          <span className="modal-data-value">{data.turbidez}</span>
        </div>
        <div className="modal-data-row" style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px dashed #E5E7EB' }}>
          <span className="modal-data-label">Dosis a Aplicar:</span>
          <span className="modal-data-highlight">{data.dosis}</span>
        </div>
        <div className="modal-actions">
          <button className="btn-cancel" onClick={onClose}>Cancelar</button>
          <button className="btn-confirm" onClick={onConfirm}>Confirmar y Ejecutar</button>
        </div>
      </div>
    </div>
  );
};
