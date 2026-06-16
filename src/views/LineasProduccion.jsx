import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { createProductionLine, deleteProductionLine, getProductionLines, updateProductionLine } from '../db';

const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: '1.5px solid var(--border-default)', borderRadius: 8, fontSize: 13, color: 'var(--text-primary)', background: 'var(--bg-input)', fontFamily: 'inherit' };
const statusMeta = {
  activa: { label: 'Activa', bg: 'rgba(5, 150, 105, 0.1)', text: 'var(--jade-green)', border: 'rgba(5, 150, 105, 0.3)' },
  inactiva: { label: 'Inactiva', bg: 'var(--bg-muted)', text: 'var(--text-secondary)', border: 'var(--border-default)' },
  mantenimiento: { label: 'En mantenimiento', bg: 'rgba(245, 158, 11, 0.1)', text: 'var(--amber)', border: 'rgba(245, 158, 11, 0.3)' },
};

export function LineasProduccionView() {
  const { user } = useAuth();
  const canManage = user?.role === 'superusuario' || user?.role === 'gerente';
  const [lines, setLines] = useState([]);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');

  const load = async () => setLines(await getProductionLines());
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, []);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const removeLine = async (line) => {
    try {
      await deleteProductionLine(line.id);
      showToast('Linea eliminada');
      load();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div style={{ padding: 24, maxWidth: 1120, margin: '0 auto', fontFamily: "'Inter', sans-serif" }}>
      {toast && <div style={{ position: 'fixed', top: 24, right: 24, zIndex: 9999, background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0', borderRadius: 10, padding: '10px 14px', fontSize: 13, fontWeight: 700 }}>{toast}</div>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 22 }}>
        <div>
          <h1 style={{ fontSize: 22, margin: 0, color: 'var(--text-primary)' }}>Lineas de Produccion</h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '4px 0 0' }}>{canManage ? 'Configuracion interna de lineas y capacidad nominal' : 'Consulta de lineas configuradas por Claritech'}</p>
        </div>
        {canManage && <button className="btn-primary" style={{ width: 'auto', height: '38px', padding: '0 16px' }} onClick={() => setModal({})}><span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: 'middle', marginRight: 6 }}>add</span>Nueva Linea</button>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
        {lines.map(line => {
          const meta = statusMeta[line.status] || statusMeta.activa;
          return (
            <div key={line.id} className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <h3 style={{ fontSize: 16, margin: 0, color: 'var(--text-primary)' }}>{line.name}</h3>
                  <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)', fontSize: 13, lineHeight: 1.45 }}>{line.description || 'Sin descripcion'}</p>
                </div>
                <span style={{ height: 24, whiteSpace: 'nowrap', borderRadius: 14, padding: '3px 9px', fontSize: 11, fontWeight: 800, background: meta.bg, color: meta.text, border: `1px solid ${meta.border}` }}>{meta.label}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Metric icon="speed" label="Capacidad" value={line.capacity_m3h ? `${line.capacity_m3h} m3/h` : 'N/D'} />
                <Metric icon="pin_drop" label="Puntos activos" value={line.active_sampling_points || 0} />
              </div>
              {canManage && (
                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  <button onClick={() => setModal(line)} style={smallButton('var(--water-blue)', 'var(--primary-blue)', 'var(--border-default)')}>Editar</button>
                  <button onClick={() => removeLine(line)} disabled={line.active_sampling_points > 0} style={smallButton('rgba(239, 68, 68, 0.1)', 'var(--red-alert)', 'rgba(239, 68, 68, 0.3)', line.active_sampling_points > 0)}>Eliminar</button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {modal && <LineModal line={modal.id ? modal : null} onClose={() => setModal(null)} onSaved={() => { setModal(null); showToast('Linea guardada'); load(); }} />}
    </div>
  );
}

function Metric({ icon, label, value }) {
  return <div style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-default)', borderRadius: 8, padding: 11, display: 'flex', gap: 9, alignItems: 'center' }}><span className="material-symbols-outlined" style={{ fontSize: 20, color: '#1B6CA8' }}>{icon}</span><div><div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-primary)' }}>{value}</div><div style={{ fontSize: 10, color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 800 }}>{label}</div></div></div>;
}

function smallButton(bg, color, border, disabled = false) {
  return { flex: 1, padding: '8px 10px', borderRadius: 8, border: `1px solid ${border}`, background: bg, color, fontWeight: 800, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1 };
}

function LineModal({ line, onClose, onSaved }) {
  const [form, setForm] = useState(line || { name: '', description: '', status: 'activa', capacity_m3h: '' });
  const submit = async (e) => {
    e.preventDefault();
    const payload = { ...form, capacity_m3h: form.capacity_m3h === '' ? null : Number(form.capacity_m3h) };
    if (line) await updateProductionLine(line.id, payload);
    else await createProductionLine(payload);
    onSaved();
  };
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9000 }}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} style={{ background: 'var(--bg-surface)', borderRadius: 14, padding: 24, width: 'min(460px, calc(100vw - 32px))', boxShadow: '0 24px 64px rgba(0,0,0,0.18)' }}>
        <h3 style={{ margin: '0 0 18px', fontSize: 17, color: 'var(--text-primary)' }}>{line ? 'Editar Linea' : 'Nueva Linea'}</h3>
        <Field label="Nombre"><input style={inputStyle} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></Field>
        <Field label="Descripcion"><textarea style={{ ...inputStyle, minHeight: 80 }} value={form.description || ''} onChange={e => setForm({ ...form, description: e.target.value })} /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Estado"><select style={inputStyle} value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option value="activa">Activa</option><option value="inactiva">Inactiva</option><option value="mantenimiento">En mantenimiento</option></select></Field>
          <Field label="Capacidad m3/h"><input type="number" step="0.1" style={inputStyle} value={form.capacity_m3h || ''} onChange={e => setForm({ ...form, capacity_m3h: e.target.value })} /></Field>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 16 }}><button type="button" onClick={onClose} style={{ flex: 1, padding: 11, borderRadius: 8, border: '1.5px solid var(--border-default)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontWeight: 700 }}>Cancelar</button><button className="btn-primary" style={{ flex: 2 }} type="submit">Guardar</button></div>
      </form>
    </div>
  );
}

function Field({ label, children }) {
  return <label style={{ display: 'block', marginBottom: 12 }}><span style={{ display: 'block', fontSize: 11, color: 'var(--text-secondary)', fontWeight: 800, textTransform: 'uppercase', marginBottom: 5 }}>{label}</span>{children}</label>;
}
