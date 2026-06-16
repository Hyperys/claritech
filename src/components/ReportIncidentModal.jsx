import { useState } from 'react';
import { createTicket } from '../db';

export const ReportIncidentModal = ({ active, onClose, onCreated }) => {
  const [descripcion, setDescripcion] = useState('');
  const [punto, setPunto] = useState('Punto General');
  const [linea, setLinea] = useState('Linea General');
  const [saving, setSaving] = useState(false);

  if (!active) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!descripcion.trim()) return;
    setSaving(true);
    try {
      const ticket = await createTicket({
        action_taken: 'Reporte manual',
        observations: descripcion.trim(),
        sampling_point: punto,
        production_line: linea,
      });
      onCreated?.(ticket);
      onClose();
      setDescripcion('');
      setPunto('Punto General');
      setLinea('Linea General');
      alert(`Incidencia reportada: ${ticket.ticket_number}`);
    } catch (err) {
      alert('Error al reportar: ' + err.message);
    }
    setSaving(false);
  };

  const overlayStyle = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 10000, fontFamily: "'Inter', sans-serif",
  };
  const cardStyle = {
    background: 'var(--bg-surface)', borderRadius: 16, padding: '32px 28px 28px',
    width: '100%', maxWidth: 480, margin: '0 16px',
    boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
  };
  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '10px 12px',
    border: '1.5px solid var(--border-default)', borderRadius: 8, fontSize: 14,
    color: 'var(--text-primary)', background: 'var(--bg-input)', fontFamily: 'inherit',
    outline: 'none', transition: 'border-color 0.2s',
  };

  return (
    <div style={overlayStyle} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={cardStyle} onClick={e => e.stopPropagation()}>
        <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--carbon-dark)', margin: '0 0 6px' }}>
          Reportar Incidencia
        </h3>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 20px' }}>
          Describe el problema detectado para generar un ticket de seguimiento.
        </p>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#4A6B7C', marginBottom: 4 }}>
              Descripción del problema *
            </label>
            <textarea style={{ ...inputStyle, minHeight: 100, resize: 'vertical' }}
              placeholder="Describe el incidente..."
              value={descripcion} onChange={e => setDescripcion(e.target.value)} required />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 20 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#4A6B7C', marginBottom: 4 }}>
                Punto de muestreo
              </label>
              <select style={inputStyle} value={punto} onChange={e => setPunto(e.target.value)}>
                <option>Punto General</option>
                <option>Entrada</option>
                <option>Salida</option>
                <option>Tanque 1</option>
                <option>Tanque 2</option>
                <option>Distribución</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#4A6B7C', marginBottom: 4 }}>
                Línea de producción
              </label>
              <select style={inputStyle} value={linea} onChange={e => setLinea(e.target.value)}>
                <option>Linea General</option>
                <option>Altamira-1</option>
                <option>Altamira-2</option>
                <option>Linea Norte</option>
                <option>Linea Sur</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button type="button" style={{
              padding: '10px 20px', background: 'var(--bg-surface)', color: 'var(--carbon-dark)',
              border: '1.5px solid var(--carbon-dark)', borderRadius: 8, fontSize: 14,
              fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
            }} onClick={onClose}>Cancelar</button>
            <button type="submit" disabled={saving || !descripcion.trim()} style={{
              padding: '10px 24px', background: 'var(--red-alert)', color: 'var(--text-on-primary)',
              border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 700,
              cursor: 'pointer', fontFamily: 'inherit',
              opacity: saving || !descripcion.trim() ? 0.7 : 1,
            }}>
              {saving ? 'Enviando...' : 'Reportar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
