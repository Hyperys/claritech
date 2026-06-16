import React, { useState, useEffect, useCallback } from 'react';
import { getAuditLogs, countAuditLogs } from '../db';

const ACCIONES = [
  { value: '', label: 'Todas las acciones' },
  { value: 'login_exitoso', label: 'Login exitoso' },
  { value: 'login_fallido', label: 'Login fallido' },
  { value: 'login_bloqueado', label: 'Cuenta bloqueada' },
  { value: 'logout', label: 'Cierre de sesión' },
  { value: 'usuario_creacion', label: 'Creación de usuario' },
  { value: 'usuario_edicion', label: 'Edición de usuario' },
  { value: 'usuario_desactivacion', label: 'Desactivación de usuario' },
  { value: 'usuario_activacion', label: 'Activación de usuario' },
  { value: 'usuario_password_reset', label: 'Reseteo de contraseña' },
  { value: 'usuario_eliminacion', label: 'Eliminación de usuario' },
  { value: 'dosificacion_inicio', label: 'Inicio de dosificación' },
  { value: 'dosificacion_cierre', label: 'Cierre de dosificación' },
  { value: 'prueba_jarras', label: 'Prueba de jarras' },
  { value: 'alerta_anomalia', label: 'Alerta de anomalía' },
  { value: 'configuracion_umbrales', label: 'Configuración de umbrales' },
  { value: 'ticket_observacion', label: 'Observación en ticket' },
  { value: 'ticket_estado', label: 'Cambio de estado ticket' },
];

const RESULTADOS = [
  { value: '', label: 'Todos los resultados' },
  { value: 'exitoso', label: 'Exitoso' },
  { value: 'fallido', label: 'Fallido' },
  { value: 'bloqueado', label: 'Bloqueado' },
];

const PAGE_SIZE = 50;

export const AuditLogView = () => {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [expandedRow, setExpandedRow] = useState(null);

  const [filtroUsuario, setFiltroUsuario] = useState('');
  const [filtroAccion, setFiltroAccion] = useState('');
  const [filtroResultado, setFiltroResultado] = useState('');
  const [filtroDesde, setFiltroDesde] = useState('');
  const [filtroHasta, setFiltroHasta] = useState('');

  const buildFilters = useCallback(() => ({
    usuario: filtroUsuario || undefined,
    accion: filtroAccion || undefined,
    resultado: filtroResultado || undefined,
    desde: filtroDesde || undefined,
    hasta: filtroHasta || undefined,
  }), [filtroUsuario, filtroAccion, filtroResultado, filtroDesde, filtroHasta]);

  const fetchLogs = useCallback(async (pageNum) => {
    setLoading(true);
    try {
      const filters = buildFilters();
      const [data, totalCount] = await Promise.all([
        getAuditLogs({ limit: PAGE_SIZE, offset: pageNum * PAGE_SIZE, ...filters }),
        countAuditLogs(filters),
      ]);
      setLogs(data);
      setTotal(totalCount);
    } catch (err) {
      console.error('Error fetching audit logs:', err);
    }
    setLoading(false);
  }, [buildFilters]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchLogs(page);
  }, [page, fetchLogs]);

  const handleSearch = () => {
    setPage(0);
    fetchLogs(0);
  };

  const handleExportCSV = () => {
    const headers = ['ID', 'Timestamp', 'Usuario', 'Rol', 'Acción', 'Detalle', 'IP', 'Resultado'];
    const rows = logs.map(log => [
      log.id_log, log.timestamp, log.usuario, log.rol, log.accion,
      (log.detalle || '').replace(/"/g, '""'),
      log.ip, log.resultado,
    ]);
    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `audit_logs_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const toggleRow = (id) => {
    setExpandedRow(expandedRow === id ? null : id);
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  const filterStyle = {
    display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end',
    padding: '16px 20px', background: 'var(--bg-muted)', borderRadius: 10,
    marginBottom: 20,
  };
  const labelStyle = { fontSize: 12, fontWeight: 600, color: '#4A6B7C', marginBottom: 4, display: 'block' };
  const inputStyle = {
    padding: '8px 12px', border: '1.5px solid var(--border-default)', borderRadius: 8, fontSize: 13,
    color: 'var(--text-primary)', background: 'var(--bg-surface)', fontFamily: 'inherit', outline: 'none',
  };
  const btnPrimary = {
    padding: '8px 20px', background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-text)', border: 'none',
    borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer',
  };
  const btnSecondary = {
    padding: '8px 20px', background: 'var(--bg-surface)', color: 'var(--carbon-dark)', border: '1.5px solid var(--carbon-dark)',
    borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer',
  };

  return (
    <div style={{ padding: '0 0 20px' }}>
      <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--carbon-dark)', marginBottom: 16 }}>
        Log de Auditoría
      </h2>

      {/* Filters */}
      <div style={filterStyle}>
        <div>
          <label style={labelStyle}>Usuario</label>
          <input style={{ ...inputStyle, width: 150 }} placeholder="Filtrar por usuario"
            value={filtroUsuario} onChange={e => setFiltroUsuario(e.target.value)} />
        </div>
        <div>
          <label style={labelStyle}>Acción</label>
          <select style={{ ...inputStyle, width: 200 }}
            value={filtroAccion} onChange={e => setFiltroAccion(e.target.value)}>
            {ACCIONES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select>
        </div>
        <div>
          <label style={labelStyle}>Resultado</label>
          <select style={{ ...inputStyle, width: 140 }}
            value={filtroResultado} onChange={e => setFiltroResultado(e.target.value)}>
            {RESULTADOS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
        <div>
          <label style={labelStyle}>Desde</label>
          <input type="date" style={inputStyle}
            value={filtroDesde} onChange={e => setFiltroDesde(e.target.value)} />
        </div>
        <div>
          <label style={labelStyle}>Hasta</label>
          <input type="date" style={inputStyle}
            value={filtroHasta} onChange={e => setFiltroHasta(e.target.value)} />
        </div>
        <button style={btnPrimary} onClick={handleSearch}>Buscar</button>
        <button style={btnSecondary} onClick={handleExportCSV}>Exportar CSV</button>
      </div>

      {/* Results info */}
      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
        {loading ? 'Cargando...' : `${total} registros encontrados (página ${page + 1} de ${totalPages || 1})`}
      </div>

      {/* Table */}
      <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border-default)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: 'var(--bg-muted)', color: 'var(--slate-blue)', fontWeight: 600 }}>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>Timestamp</th>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>Usuario</th>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>Rol</th>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>Acción</th>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>Resultado</th>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>IP</th>
              <th style={{ padding: '10px 12px', textAlign: 'center', width: 40 }}></th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 && !loading && (
              <tr><td colSpan={7} style={{ padding: 30, textAlign: 'center', color: '#94A3B8' }}>Sin registros de auditoría</td></tr>
            )}
            {logs.map(log => {
              const accionLabel = ACCIONES.find(a => a.value === log.accion)?.label || log.accion;
              const badgeBg = log.resultado === 'exitoso' ? '#D1FAE5' : log.resultado === 'fallido' ? '#FEE2E2' : '#FEF3C7';
              const badgeColor = log.resultado === 'exitoso' ? '#065F46' : log.resultado === 'fallido' ? '#991B1B' : '#92400E';
              return (
                <React.Fragment key={log.id_log}>
                  <tr style={{ borderBottom: '1px solid #F1F5F9', cursor: 'pointer' }}
                    onClick={() => toggleRow(log.id_log)}>
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                      {new Date(log.timestamp).toLocaleString('es-MX')}
                    </td>
                    <td style={{ padding: '10px 12px', fontWeight: 500 }}>{log.usuario}</td>
                    <td style={{ padding: '10px 12px', color: 'var(--text-secondary)' }}>{log.rol}</td>
                    <td style={{ padding: '10px 12px' }}>{accionLabel}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <span style={{
                        display: 'inline-block', padding: '2px 10px', borderRadius: 12,
                        fontSize: 12, fontWeight: 600, background: badgeBg, color: badgeColor,
                      }}>{log.resultado}</span>
                    </td>
                    <td style={{ padding: '10px 12px', color: '#94A3B8', fontFamily: 'monospace' }}>{log.ip || '—'}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'center', color: '#94A3B8' }}>
                      {expandedRow === log.id_log ? '▴' : '▾'}
                    </td>
                  </tr>
                  {expandedRow === log.id_log && (
                    <tr style={{ background: 'var(--bg-muted)' }}>
                      <td colSpan={7} style={{ padding: '12px 16px' }}>
                        <div style={{ fontSize: 12, color: '#4A6B7C' }}>
                          <strong>ID:</strong> {log.id_log}<br />
                          <strong>Detalle:</strong> {log.detalle || '—'}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 16, alignItems: 'center' }}>
          <button style={{ ...btnSecondary, opacity: page === 0 ? 0.5 : 1, cursor: page === 0 ? 'not-allowed' : 'pointer' }} disabled={page === 0}
            onClick={() => setPage(p => Math.max(0, p - 1))}>Anterior</button>
          <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {page + 1} / {totalPages}
          </span>
          <button style={{ ...btnSecondary, opacity: page >= totalPages - 1 ? 0.5 : 1, cursor: page >= totalPages - 1 ? 'not-allowed' : 'pointer' }} disabled={page >= totalPages - 1}
            onClick={() => setPage(p => p + 1)}>Siguiente</button>
        </div>
      )}
    </div>
  );
};
