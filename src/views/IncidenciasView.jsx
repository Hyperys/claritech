import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { getTickets, getTicketById, addTicketObservation, updateTicketStatus, deleteTicket } from '../db';

const STATUS_BADGE = {
  abierto: { bg: '#FEF3C7', color: '#92400E', label: 'Abierto' },
  seguimiento: { bg: '#DBEAFE', color: '#1E40AF', label: 'Seguimiento' },
  cerrado: { bg: '#D1FAE5', color: '#065F46', label: 'Cerrado' },
};

const PAGE_SIZE = 30;

export const IncidenciasView = () => {
  const { user } = useAuth();
  const role = user?.role;
  const canManage = role === 'gerente' || role === 'superusuario';
  const [tickets, setTickets] = useState([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [ticketDetail, setTicketDetail] = useState(null);

  const [filtroStatus, setFiltroStatus] = useState('');

  const fetchTickets = useCallback(async (pageNum) => {
    setLoading(true);
    try {
      const data = await getTickets({
        limit: PAGE_SIZE, offset: pageNum * PAGE_SIZE,
        status: filtroStatus || undefined,
      });
      setTickets(data);
    } catch (err) {
      console.error('Error fetching tickets:', err);
    }
    setLoading(false);
  }, [filtroStatus]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchTickets(page);
  }, [page, fetchTickets]);

  const handleSearch = () => {
    setPage(0);
    fetchTickets(0);
  };

  const handleSelectTicket = async (t) => {
    if (selectedTicket?.id === t.id) {
      setSelectedTicket(null);
      setTicketDetail(null);
      return;
    }
    setSelectedTicket(t);
    try {
      const detail = await getTicketById(t.id);
      setTicketDetail(detail);
    } catch {
      setTicketDetail(t);
    }
  };

  const inputStyle = {
    padding: '8px 12px', border: '1.5px solid var(--border-default)', borderRadius: 8, fontSize: 13,
    color: 'var(--text-primary)', background: 'var(--bg-surface)', fontFamily: 'inherit', outline: 'none',
  };
  const btnSecondary = {
    padding: '8px 20px', background: 'var(--bg-surface)', color: 'var(--carbon-dark)', border: '1.5px solid var(--carbon-dark)',
    borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
  };

  return (
    <div style={{ padding: '0 0 20px' }}>
      <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--carbon-dark)', marginBottom: 16 }}>
        Incidencias
      </h2>

      <div style={{
        display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end',
        padding: '16px 20px', background: 'var(--bg-muted)', borderRadius: 10, marginBottom: 20,
      }}>
        <div>
          <label style={{ fontSize: 12, fontWeight: 600, color: '#4A6B7C', marginBottom: 4, display: 'block' }}>Estado</label>
          <select style={{ ...inputStyle, width: 160 }}
            value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)}>
            <option value="">Todos</option>
            <option value="abierto">Abierto</option>
            <option value="seguimiento">Seguimiento</option>
            <option value="cerrado">Cerrado</option>
          </select>
        </div>
        <button style={{
          padding: '8px 20px', background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-text)', border: 'none',
          borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
        }} onClick={handleSearch}>Filtrar</button>
      </div>

      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
        {loading ? 'Cargando...' : `${tickets.length} registros`}
      </div>

      <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border-default)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: 'var(--water-blue)', color: 'var(--primary-blue)', fontWeight: 600 }}>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>Ticket</th>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>Fecha</th>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>Operador</th>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>Acción</th>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>Punto</th>
              <th style={{ padding: '10px 12px', textAlign: 'left' }}>Estado</th>
              <th style={{ padding: '10px 12px', textAlign: 'center' }}></th>
            </tr>
          </thead>
          <tbody>
            {tickets.length === 0 && !loading && (
              <tr><td colSpan={7} style={{ padding: 30, textAlign: 'center', color: '#94A3B8' }}>Sin incidencias registradas</td></tr>
            )}
            {tickets.map(t => {
              const badge = STATUS_BADGE[t.status] || STATUS_BADGE.abierto;
              return (
                <tr key={t.id} style={{ borderBottom: '1px solid #f1f5f9d2', cursor: 'pointer' }}
                  onClick={() => handleSelectTicket(t)}>
                  <td style={{ padding: '10px 12px', fontWeight: 600, fontFamily: 'monospace', fontSize: 12 }}>{t.ticket_number || `#${t.id}`}</td>
                  <td style={{ padding: '10px 12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap', fontSize: 12 }}>
                    {new Date(t.created_at).toLocaleString('es-MX')}
                  </td>
                  <td style={{ padding: '10px 12px', fontWeight: 500 }}>{t.operator_name}</td>
                  <td style={{ padding: '10px 12px', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.action_taken}</td>
                  <td style={{ padding: '10px 12px', color: 'var(--text-secondary)', fontSize: 12 }}>{t.sampling_point}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <span style={{
                      display: 'inline-block', padding: '2px 10px', borderRadius: 12,
                      fontSize: 11, fontWeight: 600, background: badge.bg, color: badge.color,
                    }}>{badge.label}</span>
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'center', color: '#94A3B8' }}>
                    {selectedTicket?.id === t.id ? '▴' : '▾'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selectedTicket && ticketDetail && (
        <TicketDetailPanel
          ticket={ticketDetail}
          canManage={canManage}
          onClose={() => { setSelectedTicket(null); setTicketDetail(null); }}
          onUpdate={() => { setTicketDetail(null); setSelectedTicket(null); fetchTickets(page); }}
          inputStyle={inputStyle}
          btnSecondary={btnSecondary}
        />
      )}

      {tickets.length >= PAGE_SIZE && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 16 }}>
          <button style={{ ...btnSecondary, opacity: page === 0 ? 0.5 : 1, cursor: page === 0 ? 'not-allowed' : 'pointer' }} disabled={page === 0}
            onClick={() => setPage(p => Math.max(0, p - 1))}>Anterior</button>
          <button style={{ ...btnSecondary, opacity: tickets.length < PAGE_SIZE ? 0.5 : 1, cursor: tickets.length < PAGE_SIZE ? 'not-allowed' : 'pointer' }} disabled={tickets.length < PAGE_SIZE}
            onClick={() => setPage(p => p + 1)}>Siguiente</button>
        </div>
      )}
    </div>
  );
};

function TicketDetailPanel({ ticket, canManage, onClose, onUpdate, inputStyle, btnSecondary }) {
  const [observaciones, setObservaciones] = useState(ticket.observaciones || []);
  const [newNote, setNewNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleClose = async () => {
    if (!window.confirm('¿Marcar este ticket como atendido?')) return;
    try {
      await updateTicketStatus(ticket.id, 'cerrado');
      onUpdate();
    } catch (err) {
      alert('Error al cerrar ticket: ' + err.message);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('¿Eliminar este ticket permanentemente? Esta acción no se puede deshacer.')) return;
    try {
      await deleteTicket(ticket.id);
      onUpdate();
    } catch (err) {
      alert('Error al eliminar ticket: ' + err.message);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setObservaciones(ticket.observaciones || []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket.id]);

  const handleAddNote = async () => {
    if (!newNote.trim()) return;
    setSaving(true);
    try {
      const obs = await addTicketObservation(ticket.id, newNote.trim());
      setObservaciones(prev => [...prev, obs]);
      setNewNote('');
      onUpdate();
    } catch (err) {
      alert('Error al agregar observación: ' + err.message);
    }
    setSaving(false);
  };

  return (
    <div style={{
      marginTop: 16, background: 'var(--bg-muted)', borderRadius: 10, border: '1px solid var(--border-default)',
      padding: 20,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--carbon-dark)' }}>
          {ticket.ticket_number || `#${ticket.id}`}
        </h3>
        <div style={{ display: 'flex', gap: 8 }}>
          {canManage && ticket.status !== 'cerrado' && (
            <button onClick={handleClose} style={{
              padding: '6px 14px', background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-text)', border: 'none',
              borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
            }}>Marcar como atendido</button>
          )}
          {canManage && (
            <button onClick={handleDelete} style={{
              padding: '6px 14px', background: 'var(--red-alert)', color: 'var(--text-on-primary)', border: 'none',
              borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
            }}>Eliminar</button>
          )}
          <button onClick={onClose} style={{ ...btnSecondary, padding: '6px 14px', fontSize: 12 }}>Cerrar</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 13, marginBottom: 16 }}>
        <div><strong style={{ color: '#4A6B7C' }}>Operador:</strong> {ticket.operator_name}</div>
        <div><strong style={{ color: '#4A6B7C' }}>Rol:</strong> {ticket.operator_role}</div>
        <div><strong style={{ color: '#4A6B7C' }}>Punto de muestreo:</strong> {ticket.sampling_point}</div>
        <div><strong style={{ color: '#4A6B7C' }}>Línea:</strong> {ticket.production_line}</div>
        <div><strong style={{ color: '#4A6B7C' }}>Acción:</strong> {ticket.action_taken}</div>
        <div><strong style={{ color: '#4A6B7C' }}>Estado:</strong> {ticket.status}</div>
      </div>

      {ticket.observations && (
        <div style={{ marginBottom: 12, fontSize: 13, color: 'var(--text-secondary)', background: 'var(--bg-surface)', borderRadius: 8, border: '1px solid var(--border-default)', padding: 10 }}>
          <strong>Observaciones iniciales:</strong><br />{ticket.observations}
        </div>
      )}

      {observaciones.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <strong style={{ fontSize: 13, color: '#4A6B7C', display: 'block', marginBottom: 8 }}>Historial de seguimiento:</strong>
          {observaciones.map((obs, i) => (
            <div key={obs.id || i} style={{
              padding: '10px 12px', background: 'var(--bg-surface)', borderRadius: 8,
              border: '1px solid var(--border-default)', marginBottom: 6, fontSize: 13,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <strong style={{ color: 'var(--carbon-dark)', fontSize: 12 }}>{obs.author_name || obs.author_username}</strong>
                <span style={{ color: '#94A3B8', fontSize: 11 }}>
                  {new Date(obs.created_at).toLocaleString('es-MX')}
                </span>
              </div>
              <div style={{ color: 'var(--text-primary)' }}>{obs.note}</div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <input style={{ ...inputStyle, flex: 1 }} placeholder="Agregar observación..."
          value={newNote} onChange={e => setNewNote(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleAddNote(); }} />
        <button style={{
          padding: '8px 16px', background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-text)', border: 'none',
          borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
        }} disabled={saving || !newNote.trim()} onClick={handleAddNote}>
          {saving ? '...' : 'Agregar'}
        </button>
      </div>
    </div>
  );
}
