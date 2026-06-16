import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';

// eslint-disable-next-line no-unused-vars
const ROLES_ORDER = ['operativo', 'administrativo', 'gerente'];
const ROLE_LABELS = {
  operativo:      'Operativo',
  administrativo: 'Administrativo',
  gerente:        'Gerente',
  superusuario:   'Superusuario Claritech',
};
const ROLE_COLORS = {
  operativo:      { bg: '#EFF6FF', text: '#1D4ED8', border: '#BFDBFE' },
  administrativo: { bg: '#F0FDF4', text: '#15803D', border: '#BBF7D0' },
  gerente:        { bg: '#FAF5FF', text: '#6D28D9', border: '#DDD6FE' },
  superusuario:   { bg: '#FFFBEB', text: '#B45309', border: '#FDE68A' },
};
const STATUS_LABELS = { active: 'Activo', inactive: 'Inactivo' };

/* ── RoleBadge ─────────────────────────────────────────── */
const RoleBadge = ({ role }) => {
  const c = ROLE_COLORS[role] || { bg: '#F3F4F6', text: '#374151', border: '#E5E7EB' };
  return (
    <span style={{
      fontSize: 11, fontWeight: 700, letterSpacing: '0.3px', textTransform: 'uppercase',
      background: c.bg, color: c.text, border: `1.5px solid ${c.border}`,
      borderRadius: 20, padding: '3px 10px', whiteSpace: 'nowrap'
    }}>
      {ROLE_LABELS[role] || role}
    </span>
  );
};

/* ── StatusBadge ───────────────────────────────────────── */
const StatusBadge = ({ status }) => (
  <span style={{
    fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.3px',
    background: status === 'active' ? '#F0FDF4' : '#FEF2F2',
    color: status === 'active' ? '#16A34A' : '#DC2626',
    border: `1.5px solid ${status === 'active' ? '#86EFAC' : '#FCA5A5'}`,
    borderRadius: 20, padding: '3px 10px',
    display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap'
  }}>
    <span style={{
      width: 6, height: 6, borderRadius: '50%',
      background: status === 'active' ? '#16A34A' : '#DC2626',
      display: 'inline-block'
    }}/>
    {STATUS_LABELS[status] || status}
  </span>
);

/* ── Modal backdrop ────────────────────────────────────── */
const Modal = ({ onClose, title, children }) => (
  <div style={{
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 9000, backdropFilter: 'blur(4px)'
  }} onClick={onClose}>
    <div style={{
      background: 'var(--bg-surface)', borderRadius: 16, width: '100%', maxWidth: 480,
      padding: '28px 32px', boxShadow: '0 24px 64px rgba(0,0,0,0.18)',
      animation: 'fadeIn 0.25s ease',
    }} onClick={e => e.stopPropagation()}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h3 style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>{title}</h3>
        <button onClick={onClose} style={{
          background: 'none', border: 'none', cursor: 'pointer', fontSize: 20,
          color: 'var(--text-secondary)', fontFamily: 'Material Symbols Outlined', padding: 4, borderRadius: 6,
          transition: 'color 0.2s', lineHeight: 1,
        }}>close</button>
      </div>
      {children}
    </div>
  </div>
);

/* ── Form field ────────────────────────────────────────── */
const Field = ({ label, error, children }) => (
  <div style={{ marginBottom: 16 }}>
    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
      {label}
    </label>
    {children}
    {error && <p style={{ fontSize: 11, color: '#DC2626', marginTop: 4 }}>{error}</p>}
  </div>
);

const inputStyle = {
  width: '100%', boxSizing: 'border-box', padding: '10px 12px',
  border: '1.5px solid var(--border-default)', borderRadius: 8, fontSize: 14,
  color: 'var(--text-primary)', background: 'var(--bg-input)', fontFamily: 'inherit',
  transition: 'border-color 0.2s',
};

/* ══════════════════════════════════════════════════════════
   USER MANAGEMENT MAIN COMPONENT
══════════════════════════════════════════════════════════ */
export function UserManagementView() {
  const { authFetch, user: currentUser } = useAuth();
  const isSuperuser = currentUser?.role === 'superusuario';
  const isGerente   = currentUser?.role === 'gerente';

  const [users, setUsers]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole]     = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  // Modals
  const [createModal, setCreateModal] = useState(false);
  const [editModal, setEditModal]     = useState(null);   // user object
  const [deleteModal, setDeleteModal] = useState(null);   // user object
  const [pwModal, setPwModal]         = useState(null);   // user object

  // Alerts
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ── Fetch Users ────────────────────────────────────────
  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/users');
      if (!res.ok) throw new Error((await res.json()).detail);
      setUsers(await res.json());
    } catch (e) {
      showToast(e.message || 'Error al cargar usuarios', 'error');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  // ── Filter ────────────────────────────────────────────
  const filtered = users.filter(u => {
    const q = search.toLowerCase();
    const matchSearch = !q || u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q);
    const matchRole   = filterRole   === 'all' || u.role   === filterRole;
    const matchStatus = filterStatus === 'all' || u.status === filterStatus;
    return matchSearch && matchRole && matchStatus;
  });

  // ── Toggle Status (Gerente & Superusuario) ─────────────
  const toggleStatus = async (u) => {
    const newStatus = u.status === 'active' ? 'inactive' : 'active';
    try {
      const res = await authFetch(`/api/users/${u.username}`, {
        method: 'PUT',
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error((await res.json()).detail);
      showToast(`Usuario ${u.name} ${newStatus === 'active' ? 'activado' : 'desactivado'} con éxito`);
      fetchUsers();
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  // ── Delete User ───────────────────────────────────────
  const deleteUser = async (u) => {
    try {
      const res = await authFetch(`/api/users/${u.username}`, { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json()).detail);
      showToast(`Usuario ${u.name} eliminado`);
      setDeleteModal(null);
      fetchUsers();
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  const canToggleStatus = (u) => {
    if (isSuperuser) return u.username !== currentUser.username;
    if (isGerente)   return ['operativo', 'administrativo'].includes(u.role);
    return false;
  };

  const formatDate = (str) => {
    if (!str) return '—';
    const d = new Date(str);
    return d.toLocaleString('es-MX', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div style={{ fontFamily: "'Inter', sans-serif", padding: '24px', maxWidth: 1100, margin: '0 auto' }}>
      <style>{`
        @keyframes fadeIn { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
        .user-row:hover { background: var(--bg-muted) !important; }
        .action-btn:hover { opacity: 0.85; transform: translateY(-1px); }
        .tag-filter.active { background: #1B6CA8 !important; color: #fff !important; border-color: #1B6CA8 !important; }
      `}</style>

      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed', top: 24, right: 24, zIndex: 99999,
          background: toast.type === 'error' ? '#FEF2F2' : '#F0FDF4',
          border: `1px solid ${toast.type === 'error' ? '#FCA5A5' : '#86EFAC'}`,
          color: toast.type === 'error' ? '#991B1B' : '#15803D',
          borderRadius: 12, padding: '12px 18px', fontSize: 13, fontWeight: 600,
          boxShadow: '0 8px 24px rgba(0,0,0,0.12)', animation: 'fadeIn 0.3s ease',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 18 }}>
            {toast.type === 'error' ? 'error' : 'check_circle'}
          </span>
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
            {isSuperuser ? 'Gestión de Usuarios' : 'Usuarios de mi Planta'}
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '4px 0 0' }}>
            {isSuperuser ? 'Administración completa de cuentas del sistema' : `Planta: ${currentUser?.plant || '—'}`}
          </p>
        </div>
        {isSuperuser && (
          <button
            id="create-user-btn"
            onClick={() => setCreateModal(true)}
            style={{
              background: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)', border: 'none', borderRadius: 10,
              padding: '10px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'inherit',
              transition: 'all 0.2s',
            }}
          >
            <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 20 }}>person_add</span>
            Nuevo Usuario
          </button>
        )}
      </div>

      {/* Stats row */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
        {[
          { label: 'Total', value: users.length, icon: 'group', color: '#1B6CA8' },
          { label: 'Activos', value: users.filter(u => u.status === 'active').length, icon: 'check_circle', color: '#15803D' },
          { label: 'Inactivos', value: users.filter(u => u.status === 'inactive').length, icon: 'cancel', color: '#DC2626' },
          { label: 'Bloqueados', value: users.filter(u => u.locked_until && new Date(u.locked_until) > new Date()).length, icon: 'lock', color: '#B45309' },
        ].map(s => (
          <div key={s.label} style={{
            background: 'var(--bg-surface)', border: '1.5px solid var(--border-default)', borderRadius: 12,
            padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 12,
            flex: 1, minWidth: 140,
          }}>
            <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 24, color: s.color }}>{s.icon}</span>
            <div>
              <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>{s.value}</div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.4px', marginTop: 2 }}>{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <span style={{
            position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)',
            fontFamily: 'Material Symbols Outlined', fontSize: 18, color: 'var(--text-secondary)',
          }}>search</span>
          <input
            type="text"
            placeholder="Buscar por nombre, usuario o correo..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ ...inputStyle, paddingLeft: 36, borderRadius: 10 }}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {['all', 'operativo', 'administrativo', 'gerente', ...(isSuperuser ? ['superusuario'] : [])].map(r => (
            <button key={r} onClick={() => setFilterRole(r)}
              className={`tag-filter ${filterRole === r ? 'active' : ''}`}
              style={{
                padding: '7px 14px', borderRadius: 20, border: '1.5px solid var(--border-default)',
                background: 'var(--bg-surface)', fontSize: 12, fontWeight: filterRole === r ? 700 : 500, cursor: 'pointer',
                color: 'var(--text-secondary)', fontFamily: 'inherit', transition: 'all 0.2s',
              }}>
              {r === 'all' ? 'Todos los roles' : ROLE_LABELS[r]}
            </button>
          ))}
          {['all', 'active', 'inactive'].map(s => (
            <button key={s} onClick={() => setFilterStatus(s)}
              className={`tag-filter ${filterStatus === s ? 'active' : ''}`}
              style={{
                padding: '7px 14px', borderRadius: 20, border: '1.5px solid var(--border-default)',
                background: 'var(--bg-surface)', fontSize: 12, fontWeight: filterStatus === s ? 700 : 500, cursor: 'pointer',
                color: 'var(--text-secondary)', fontFamily: 'inherit', transition: 'all 0.2s',
              }}>
              {s === 'all' ? 'Cualquier estado' : STATUS_LABELS[s]}
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      <div style={{ overflowX: 'auto', borderRadius: 14, border: '1.5px solid var(--border-default)', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, background: 'var(--bg-surface)', minWidth: 680 }}>
          <thead>
            <tr style={{ background: 'var(--bg-muted)', borderBottom: '1.5px solid var(--border-default)' }}>
              {['Usuario', 'Rol', 'Estado', 'Último Acceso', 'Planta', 'Acciones'].map(h => (
                <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px', whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: 14 }}>
                  <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 32, display: 'block', marginBottom: 8, color: '#CBD5E1' }}>hourglass_empty</span>
                  Cargando usuarios…
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: 14 }}>
                  <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 32, display: 'block', marginBottom: 8, color: '#CBD5E1' }}>person_search</span>
                  No se encontraron usuarios
                </td>
              </tr>
            ) : filtered.map(u => (
              <tr key={u.id} className="user-row" style={{ borderBottom: '1px solid var(--border-default)', transition: 'background 0.15s' }}>
                {/* Name / Username */}
                <td style={{ padding: '14px 16px' }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{u.name}</div>
                  <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 2 }}>@{u.username}</div>
                  {u.email && <div style={{ fontSize: 11, color: '#94A3B8' }}>{u.email}</div>}
                  {u.locked_until && new Date(u.locked_until) > new Date() && (
                    <div style={{ fontSize: 10, background: 'rgba(245, 158, 11, 0.15)', color: 'var(--amber)', borderRadius: 4, padding: '2px 6px', marginTop: 3, display: 'inline-block' }}>
                      🔒 Bloqueado
                    </div>
                  )}
                </td>
                <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}><RoleBadge role={u.role} /></td>
                <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}><StatusBadge status={u.status} /></td>
                <td style={{ padding: '14px 16px', fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{formatDate(u.last_access)}</td>
                <td style={{ padding: '14px 16px', fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{u.plant || '—'}</td>
                {/* Actions */}
                <td style={{ padding: '14px 16px' }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {isSuperuser && (
                      <>
                        <button
                          title="Editar usuario"
                          onClick={() => setEditModal(u)}
                          className="action-btn"
                          style={{
                            background: 'var(--btn-edit-bg)', border: '1px solid var(--btn-edit-border)', borderRadius: 7,
                            padding: '5px', cursor: 'pointer', color: 'var(--btn-edit-text)', lineHeight: 1,
                            fontFamily: 'Material Symbols Outlined', fontSize: 16, transition: 'all 0.2s', fontWeight: 700,
                          }}>edit</button>
                        <button
                          title="Resetear contraseña"
                          onClick={() => setPwModal(u)}
                          className="action-btn"
                          style={{
                            background: 'var(--btn-key-bg)', border: '1px solid var(--btn-key-border)', borderRadius: 7,
                            padding: '5px', cursor: 'pointer', color: 'var(--btn-key-text)', lineHeight: 1,
                            fontFamily: 'Material Symbols Outlined', fontSize: 16, transition: 'all 0.2s', fontWeight: 700,
                          }}>key</button>
                      </>
                    )}
                    {canToggleStatus(u) && (
                      <button
                        title={u.status === 'active' ? 'Desactivar cuenta' : 'Activar cuenta'}
                        onClick={() => toggleStatus(u)}
                        className="action-btn"
                        style={{
                          background: u.status === 'active' ? 'var(--btn-delete-bg)' : 'var(--btn-active-bg)',
                          border: `1px solid ${u.status === 'active' ? 'var(--btn-delete-border)' : 'var(--btn-active-border)'}`,
                          borderRadius: 7, padding: '5px', cursor: 'pointer',
                          color: u.status === 'active' ? 'var(--btn-delete-text)' : 'var(--btn-active-text)', lineHeight: 1,
                          fontFamily: 'Material Symbols Outlined', fontSize: 16, transition: 'all 0.2s', fontWeight: 700,
                        }}>{u.status === 'active' ? 'block' : 'check_circle'}</button>
                    )}
                    {isSuperuser && u.username !== currentUser.username && (
                      <button
                        title="Eliminar usuario"
                        onClick={() => setDeleteModal(u)}
                        className="action-btn"
                        style={{
                          background: 'var(--btn-delete-bg)', border: '1px solid var(--btn-delete-border)', borderRadius: 7,
                          padding: '5px', cursor: 'pointer', color: 'var(--btn-delete-text)', lineHeight: 1,
                          fontFamily: 'Material Symbols Outlined', fontSize: 16, transition: 'all 0.2s', fontWeight: 700,
                        }}>delete</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── CREATE USER MODAL ─────────────────────────────────── */}
      {createModal && (
        <CreateUserModal
          authFetch={authFetch}
          onClose={() => setCreateModal(false)}
          onSuccess={() => { fetchUsers(); showToast('Usuario creado con éxito'); }}
        />
      )}

      {/* ── EDIT USER MODAL ───────────────────────────────────── */}
      {editModal && (
        <EditUserModal
          user={editModal}
          authFetch={authFetch}
          currentUser={currentUser}
          onClose={() => setEditModal(null)}
          onSuccess={() => { fetchUsers(); showToast('Usuario actualizado'); }}
        />
      )}

      {/* ── DELETE CONFIRM MODAL ──────────────────────────────── */}
      {deleteModal && (
        <Modal title="Eliminar usuario" onClose={() => setDeleteModal(null)}>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 20, lineHeight: 1.6 }}>
            ¿Estás seguro de eliminar a <strong>{deleteModal.name}</strong> (@{deleteModal.username})?
            <br/>
            <span style={{ color: '#DC2626', fontSize: 12 }}>Esta acción no puede deshacerse.</span>
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={() => setDeleteModal(null)} style={{
              flex: 1, padding: '10px', borderRadius: 8, border: '1.5px solid var(--border-default)',
              background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: 14, fontWeight: 700,
              cursor: 'pointer', fontFamily: 'inherit'
            }}>Cancelar</button>
            <button onClick={() => deleteUser(deleteModal)} style={{
              flex: 1, padding: '10px', borderRadius: 8, border: 'none',
              background: 'var(--red-alert)', color: 'var(--text-on-primary)', fontSize: 14, fontWeight: 700,
              cursor: 'pointer', fontFamily: 'inherit'
            }}>Eliminar</button>
          </div>
        </Modal>
      )}

      {/* ── RESET PASSWORD MODAL ──────────────────────────────── */}
      {pwModal && (
        <ResetPasswordModal
          user={pwModal}
          authFetch={authFetch}
          onClose={() => setPwModal(null)}
          onSuccess={() => showToast('Contraseña actualizada con éxito')}
        />
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   CREATE USER MODAL
══════════════════════════════════════════════════════════ */
function CreateUserModal({ authFetch, onClose, onSuccess }) {
  const [form, setForm] = useState({
    name: '', email: '', username: '', password: '', role: 'operativo', plant: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.name || !form.username || !form.password) {
      setError('Nombre, usuario y contraseña son requeridos');
      return;
    }
    setLoading(true);
    try {
      const res = await authFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error((await res.json()).detail);
      onSuccess();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const set = (k, v) => setForm(prev => ({ ...prev, [k]: v }));

  return (
    <Modal title="Crear Nuevo Usuario" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 16px' }}>
          <div style={{ gridColumn: '1/-1' }}>
            <Field label="Nombre completo">
              <input style={inputStyle} placeholder="Ej. Juan García López" value={form.name} onChange={e => set('name', e.target.value)} />
            </Field>
          </div>
          <Field label="Nombre de usuario">
            <input style={inputStyle} placeholder="juan.garcia" value={form.username} onChange={e => set('username', e.target.value)} />
          </Field>
          <Field label="Correo electrónico">
            <input style={inputStyle} type="email" placeholder="juan@empresa.com" value={form.email} onChange={e => set('email', e.target.value)} />
          </Field>
          <Field label="Contraseña inicial">
            <input style={inputStyle} type="password" placeholder="Mínimo 6 caracteres" value={form.password} onChange={e => set('password', e.target.value)} />
          </Field>
          <Field label="Rol">
            <select style={inputStyle} value={form.role} onChange={e => set('role', e.target.value)}>
              {['operativo', 'administrativo', 'gerente'].map(r => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </Field>
          <div style={{ gridColumn: '1/-1' }}>
            <Field label="Planta asignada">
              <input style={inputStyle} placeholder="Ej. Altamira-1" value={form.plant} onChange={e => set('plant', e.target.value)} />
            </Field>
          </div>
        </div>

        {error && (
          <div style={{ background: '#FEF2F2', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: '#991B1B', fontSize: 13 }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
          <button type="button" onClick={onClose} style={{
            flex: 1, padding: '11px', borderRadius: 9, border: '1.5px solid var(--border-default)',
            background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: 14, fontWeight: 700,
            cursor: 'pointer', fontFamily: 'inherit'
          }}>Cancelar</button>
          <button type="submit" disabled={loading} style={{
            flex: 2, padding: '11px', borderRadius: 9, border: 'none',
            background: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-text)', fontSize: 14, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer',
            fontFamily: 'inherit', opacity: loading ? 0.7 : 1,
          }}>{loading ? 'Creando...' : 'Crear Usuario'}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ══════════════════════════════════════════════════════════
   EDIT USER MODAL
══════════════════════════════════════════════════════════ */
function EditUserModal({ user, authFetch, currentUser, onClose, onSuccess }) {
  const [form, setForm] = useState({
    name: user.name, email: user.email || '', role: user.role, plant: user.plant || '', status: user.status
  });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(`/api/users/${user.username}`, {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error((await res.json()).detail);
      onSuccess();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const set = (k, v) => setForm(prev => ({ ...prev, [k]: v }));
  const isSelf = user.username === currentUser.username;

  return (
    <Modal title={`Editar — @${user.username}`} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <Field label="Nombre completo">
          <input style={inputStyle} value={form.name} onChange={e => set('name', e.target.value)} />
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 16px' }}>
          <Field label="Correo electrónico">
            <input style={inputStyle} type="email" value={form.email} onChange={e => set('email', e.target.value)} />
          </Field>
          <Field label="Planta asignada">
            <input style={inputStyle} value={form.plant} onChange={e => set('plant', e.target.value)} />
          </Field>
          <Field label="Rol">
            <select style={inputStyle} value={form.role} onChange={e => set('role', e.target.value)}
              disabled={isSelf && user.role === 'superusuario'}>
              {['operativo', 'administrativo', 'gerente', 'superusuario'].map(r => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </Field>
          <Field label="Estado">
            <select style={inputStyle} value={form.status} onChange={e => set('status', e.target.value)}
              disabled={isSelf}>
              <option value="active">Activo</option>
              <option value="inactive">Inactivo</option>
            </select>
          </Field>
        </div>
        {error && (
          <div style={{ background: '#FEF2F2', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: '#991B1B', fontSize: 13 }}>
            {error}
          </div>
        )}
        <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
          <button type="button" onClick={onClose} style={{
            flex: 1, padding: '11px', borderRadius: 9, border: '1.5px solid var(--border-default)',
            background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: 14, fontWeight: 700,
            cursor: 'pointer', fontFamily: 'inherit'
          }}>Cancelar</button>
          <button type="submit" disabled={loading} style={{
            flex: 2, padding: '11px', borderRadius: 9, border: 'none',
            background: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-text)', fontSize: 14, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer',
            fontFamily: 'inherit', opacity: loading ? 0.7 : 1,
          }}>{loading ? 'Guardando...' : 'Guardar Cambios'}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ══════════════════════════════════════════════════════════
   RESET PASSWORD MODAL
══════════════════════════════════════════════════════════ */
function ResetPasswordModal({ user, authFetch, onClose, onSuccess }) {
  const [pw, setPw]           = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (pw !== confirm) { setError('Las contraseñas no coinciden'); return; }
    if (pw.length < 6)  { setError('La contraseña debe tener al menos 6 caracteres'); return; }
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(`/api/users/${user.username}`, {
        method: 'PUT',
        body: JSON.stringify({ password: pw }),
      });
      if (!res.ok) throw new Error((await res.json()).detail);
      onSuccess();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title={`Resetear contraseña — @${user.username}`} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <Field label="Nueva contraseña">
          <input style={inputStyle} type="password" placeholder="Mínimo 6 caracteres"
            value={pw} onChange={e => setPw(e.target.value)} />
        </Field>
        <Field label="Confirmar contraseña">
          <input style={inputStyle} type="password" placeholder="Repite la contraseña"
            value={confirm} onChange={e => setConfirm(e.target.value)} />
        </Field>
        {error && (
          <div style={{ background: '#FEF2F2', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: '#991B1B', fontSize: 13 }}>
            {error}
          </div>
        )}
        <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
          <button type="button" onClick={onClose} style={{
            flex: 1, padding: '11px', borderRadius: 9, border: '1.5px solid var(--border-default)',
            background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: 14, fontWeight: 700,
            cursor: 'pointer', fontFamily: 'inherit'
          }}>Cancelar</button>
          <button type="submit" disabled={loading} style={{
            flex: 2, padding: '11px', borderRadius: 9, border: 'none',
            background: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-text)', fontSize: 14, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer',
            fontFamily: 'inherit', opacity: loading ? 0.7 : 1,
          }}>{loading ? 'Actualizando...' : 'Actualizar Contraseña'}</button>
        </div>
      </form>
    </Modal>
  );
}
