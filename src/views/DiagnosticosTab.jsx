import React, { useState, useEffect } from 'react';
import { getStats } from '../db';

export const DiagnosticosTab = () => {
  const [stats, setStats] = useState({
    total_sessions: 0,
    open_sessions: 0,
    optimal_sessions: 0,
    non_optimal_sessions: 0,
    total_dosing_events: 0,
    avg_pre_ph: null,
    avg_pre_temp: null
  });

  useEffect(() => {
    (async () => {
      try {
        const data = await getStats();
        setStats(data);
      } catch (err) {
        console.error('Error fetching stats:', err);
      }
    })();
  }, []);

  return (
    <div className="diag-grid">
      <div className="diag-card">
        <div className="diag-title">Edge Node (Hardware)</div>
        <div className="diag-item"><span className="diag-label">Uso de CPU</span><span className="diag-val">12%</span></div>
        <div className="diag-item"><span className="diag-label">Memoria RAM</span><span className="diag-val">840MB / 4GB</span></div>
        <div className="diag-item"><span className="diag-label">Temperatura</span><span className="diag-val val-warning" style={{display: 'flex', alignItems: 'center', gap: '4px'}}>85°C <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg></span></div>
        <div className="diag-item"><span className="diag-label">Base de Datos SQLite</span><span className="diag-val val-ok">Online</span></div>
      </div>
      
      <div className="diag-card">
        <div className="diag-title">Estadísticas Base de Datos</div>
        <div className="diag-item"><span className="diag-label">Sesiones Totales</span><span className="diag-val">{stats.total_sessions}</span></div>
        <div className="diag-item"><span className="diag-label">Sesiones Abiertas</span><span className="diag-val val-warning">{stats.open_sessions}</span></div>
        <div className="diag-item"><span className="diag-label">Dosificaciones</span><span className="diag-val">{stats.total_dosing_events}</span></div>
        <div className="diag-item"><span className="diag-label">Ciclos Óptimos (Éxito)</span><span className="diag-val val-ok">{stats.optimal_sessions}</span></div>
      </div>

      <div className="diag-card">
        <div className="diag-title">Agentes de Inteligencia</div>
        <div className="diag-item"><span className="diag-label">Agente Reactivo (ID3)</span><span className="diag-val val-ok">Activo</span></div>
        <div className="diag-item"><span className="diag-label">Precisión Modelo</span><span className="diag-val">98.4%</span></div>
        <div className="diag-item"><span className="diag-label">Guardián NOM (KNN)</span><span className="diag-val val-ok">Activo</span></div>
        <div className="diag-item"><span className="diag-label">Última Actualización</span><span className="diag-val">Ayer, 02:00 AM</span></div>
      </div>
    </div>
  );
};
