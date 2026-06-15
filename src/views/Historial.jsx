import React, { useState, useEffect } from 'react';
import { getHistorySessions, exportMLDataAsCSV } from '../db';

export const HistorialView = () => {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const data = await getHistorySessions();
        setSessions(data);
      } catch (err) {
        console.error('Error fetching history:', err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleExportCSV = async () => {
    try {
      const csvContent = await exportMLDataAsCSV();
      if (!csvContent) {
        alert('No hay datos de entrenamiento (sesiones cerradas) para exportar.');
        return;
      }
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `claritech_ml_data_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Error exporting CSV:', err);
      alert('Error al exportar CSV: ' + err.message);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const date = new Date(dateStr.replace(' ', 'T'));
    if (isNaN(date.getTime())) return dateStr;
    return date.toLocaleString('es-MX', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  return (
    <div className="historial-card">
      <div className="table-header">
        <div className="table-title">Registro de Dosificación y Cumplimiento</div>
        <button onClick={handleExportCSV} className="btn-export" style={{display: 'flex', alignItems: 'center', gap: '6px'}}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="7 10 12 15 17 10"></polyline>
            <line x1="12" y1="15" x2="12" y2="3"></line>
          </svg>
          Exportar CSV (ML)
        </button>
      </div>
      <div className="table-responsive-wrapper">
        <table className="historial-table">
          <thead>
            <tr>
              <th>Fecha / Hora</th>
              <th style={{ textAlign: 'right' }}>pH</th>
              <th style={{ textAlign: 'right' }}>Temp</th>
              <th style={{ textAlign: 'right' }}>TDS</th>
              <th style={{ textAlign: 'right' }}>Oxi</th>
              <th>Coagulante</th>
              <th style={{ textAlign: 'right' }}>Dosis Coag.</th>
              <th>Floculante</th>
              <th style={{ textAlign: 'right' }}>Dosis Floc.</th>
              <th>Estado / Modo</th>
              <th>Autorizado Por</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="11" style={{ textAlign: 'center', color: 'var(--slate-light)', padding: '24px' }}>
                  Cargando historial...
                </td>
              </tr>
            ) : sessions.length === 0 ? (
              <tr>
                <td colSpan="11" style={{ textAlign: 'center', color: 'var(--slate-light)', padding: '24px' }}>
                  No hay registros de dosificación en la base de datos.
                </td>
              </tr>
            ) : (
              sessions.map((row) => (
                <tr key={row.id}>
                  <td>{formatDate(row.opened_at)}</td>
                  <td style={{ textAlign: 'right' }}>{row.pre_ph}</td>
                  <td style={{ textAlign: 'right' }}>{row.pre_temperature} °C</td>
                  <td style={{ textAlign: 'right' }}>{row.pre_tds} ppm</td>
                  <td style={{ textAlign: 'right' }}>{row.pre_do} mg/L</td>
                  <td title={row.coagulant_name || 'No aplicado'}>
                    {row.coagulant_name ? (row.coagulant_name.length > 15 ? row.coagulant_name.substring(0, 15) + '...' : row.coagulant_name) : '-'}
                  </td>
                  <td style={{ textAlign: 'right' }}>{row.coagulant_dose_mgl ? `${row.coagulant_dose_mgl} mg/L` : '-'}</td>
                  <td title={row.flocculant_name || 'No aplicado'}>
                    {row.flocculant_name ? (row.flocculant_name.length > 15 ? row.flocculant_name.substring(0, 15) + '...' : row.flocculant_name) : '-'}
                  </td>
                  <td style={{ textAlign: 'right' }}>{row.flocculant_dose_mgl ? `${row.flocculant_dose_mgl} ppm` : '-'}</td>
                  <td>
                    {row.status === 'open' ? (
                      <span className="td-status" style={{ background: 'rgba(59, 130, 246, 0.1)', color: '#3B82F6' }}>
                        Abierto (En curso)
                      </span>
                    ) : row.is_optimal === 1 ? (
                      <span className="td-status status-auto">
                        Óptimo ({row.mode === 'inteligente' ? 'Auto' : 'Manual'})
                      </span>
                    ) : (
                      <span className="td-status status-manual">
                        No Óptimo (Fallo)
                      </span>
                    )}
                  </td>
                  <td>{row.operator_name}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
