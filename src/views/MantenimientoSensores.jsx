import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getSensors, getProductionLines, createSensor, registerSensorMaintenance } from '../db';

const inputStyle = {
  width: '100%', padding: '10px 12px', border: '1.5px solid var(--border-default)',
  borderRadius: 8, fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box',
  background: 'var(--bg-surface)', color: 'var(--text-primary)',
};

const stateColor = {
  green: { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0', icon: 'check_circle' },
  yellow: { bg: '#FFFBEB', text: '#B45309', border: '#FDE68A', icon: 'schedule' },
  red: { bg: '#FEF2F2', text: '#B91C1C', border: '#FCA5A5', icon: 'warning' },
};

function Badge({ sensor }) {
  const c = stateColor[sensor.maintenance_color] || stateColor.green;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, borderRadius: 18,
      padding: '4px 10px', fontSize: 11, fontWeight: 700, background: c.bg,
      color: c.text, border: `1px solid ${c.border}`, whiteSpace: 'nowrap',
    }}>
      <span className="material-symbols-outlined" style={{ fontSize: 15 }}>{c.icon}</span>
      {sensor.maintenance_state}
    </span>
  );
}

export function MantenimientoSensoresView() {
  const { user } = useAuth();
  const isSuper = user?.role === 'superusuario';
  const [sensors, setSensors] = useState([]);
  const [lines, setLines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [sensorData, lineData] = await Promise.all([getSensors(), getProductionLines()]);
      setSensors(sensorData);
      setLines(lineData);
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, []);

  const summary = useMemo(() => ({
    total: sensors.length,
    urgent: sensors.filter(s => s.maintenance_color === 'red').length,
    soon: sensors.filter(s => s.maintenance_color === 'yellow').length,
    ok: sensors.filter(s => s.maintenance_color === 'green').length,
  }), [sensors]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  return (
    <div style={{ padding: 24, maxWidth: 1180, margin: '0 auto', fontFamily: "'Inter', sans-serif" }}>
      {toast && <div style={{ position: 'fixed', top: 24, right: 24, zIndex: 9999, background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0', borderRadius: 10, padding: '10px 14px', fontSize: 13, fontWeight: 700 }}>{toast}</div>}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 22 }}>
        <div>
          <h1 style={{ fontSize: 22, margin: 0, color: 'var(--text-primary)' }}>Mantenimiento de Sensores</h1>
          <p style={{ fontSize: 13, color: '#64748B', margin: '4px 0 0' }}>Vida util, revisiones manuales y semaforo por punto de muestreo</p>
        </div>
        {isSuper && (
          <button className="btn-primary" style={{ width: 'auto', height: '38px', padding: '0 16px' }} onClick={() => setModal({ type: 'sensor' })}>
            <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: 'middle', marginRight: 6 }}>add_circle</span>
            Nuevo Sensor
          </button>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(140px, 1fr))', gap: 12, marginBottom: 18 }}>
        {[
          ['Sensores', summary.total, 'sensors', '#1B6CA8'],
          ['Optimos', summary.ok, 'check_circle', '#059669'],
          ['Proximos', summary.soon, 'schedule', '#B45309'],
          ['Urgentes', summary.urgent, 'warning', '#DC2626'],
        ].map(([label, value, icon, color]) => (
          <div key={label} className="card" style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="material-symbols-outlined" style={{ color, fontSize: 28 }}>{icon}</span>
            <div><div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>{value}</div><div style={{ fontSize: 11, color: '#64748B', textTransform: 'uppercase', fontWeight: 700 }}>{label}</div></div>
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 0.8fr 0.8fr 1fr 110px', gap: 12, padding: '12px 18px', background: 'var(--bg-muted)', borderBottom: '1px solid var(--border-default)', fontSize: 11, fontWeight: 800, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
          <span>Sensor</span><span>Punto</span><span>Linea</span><span>Vida</span><span>Sin revision</span><span>Estado</span><span>Accion</span>
        </div>
        {loading ? (
          <div style={{ padding: 34, textAlign: 'center', color: '#64748B' }}>Cargando sensores...</div>
        ) : sensors.map(sensor => (
          <div key={sensor.id} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 0.8fr 0.8fr 1fr 110px', gap: 12, padding: '14px 18px', alignItems: 'center', borderBottom: '1px solid var(--border-default)', fontSize: 13 }}>
            <div><strong style={{ color: 'var(--text-primary)' }}>{sensor.sensor_id}</strong><div style={{ color: '#64748B', fontSize: 12 }}>{sensor.sensor_type}</div></div>
            <span style={{ color: 'var(--text-primary)' }}>{sensor.sampling_point}</span>
            <span style={{ color: '#64748B' }}>{sensor.production_line_name || 'Sin linea'}</span>
            <span style={{ color: sensor.life_consumed_percent > 90 ? '#DC2626' : '#334155', fontWeight: 700 }}>{sensor.life_consumed_percent}%</span>
            <span style={{ color: 'var(--text-primary)' }}>{sensor.days_without_review} dias</span>
            <Badge sensor={sensor} />
            {isSuper ? (
              <button title="Registrar mantenimiento" onClick={() => setModal({ type: 'maintenance', sensor })} style={{ border: '1px solid var(--border-default)', background: 'var(--water-blue)', color: 'var(--primary-blue)', borderRadius: 8, padding: 7, cursor: 'pointer', fontFamily: 'Material Symbols Outlined' }}>build</button>
            ) : <span style={{ color: '#94A3B8' }}>Solo lectura</span>}
          </div>
        ))}
      </div>

      {modal?.type === 'maintenance' && (
        <MaintenanceModal sensor={modal.sensor} onClose={() => setModal(null)} onSaved={() => { setModal(null); showToast('Mantenimiento registrado'); load(); }} />
      )}
      {modal?.type === 'sensor' && (
        <SensorModal lines={lines} onClose={() => setModal(null)} onSaved={() => { setModal(null); showToast('Sensor registrado'); load(); }} />
      )}
    </div>
  );
}

function MaintenanceModal({ sensor, onClose, onSaved }) {
  const [form, setForm] = useState({ maintenance_date: new Date().toISOString().slice(0, 10), technician: '', observations: '' });
  const submit = async (e) => {
    e.preventDefault();
    await registerSensorMaintenance(sensor.id, form);
    onSaved();
  };
  return <Modal title={`Mantenimiento - ${sensor.sensor_id}`} onClose={onClose}><form onSubmit={submit}><Field label="Fecha"><input type="date" style={inputStyle} value={form.maintenance_date} onChange={e => setForm({ ...form, maintenance_date: e.target.value })} /></Field><Field label="Tecnico"><input style={inputStyle} value={form.technician} onChange={e => setForm({ ...form, technician: e.target.value })} required /></Field><Field label="Observaciones"><textarea style={{ ...inputStyle, minHeight: 80 }} value={form.observations} onChange={e => setForm({ ...form, observations: e.target.value })} /></Field><Actions onClose={onClose} label="Registrar" /></form></Modal>;
}

function SensorModal({ lines, onClose, onSaved }) {
  const [form, setForm] = useState({ sensor_id: '', sensor_type: 'pH', sampling_point: '', production_line_id: '', installation_date: new Date().toISOString().slice(0, 10), useful_life_days: 365, maintenance_threshold_days: 90 });
  const submit = async (e) => {
    e.preventDefault();
    await createSensor({ ...form, production_line_id: form.production_line_id ? Number(form.production_line_id) : null, useful_life_days: Number(form.useful_life_days), maintenance_threshold_days: Number(form.maintenance_threshold_days) });
    onSaved();
  };
  return <Modal title="Nuevo Sensor" onClose={onClose}><form onSubmit={submit}><Field label="ID del sensor"><input style={inputStyle} value={form.sensor_id} onChange={e => setForm({ ...form, sensor_id: e.target.value })} required /></Field><Field label="Tipo"><select style={inputStyle} value={form.sensor_type} onChange={e => setForm({ ...form, sensor_type: e.target.value })}>{['pH', 'Temperatura', 'TDS', 'OD'].map(t => <option key={t}>{t}</option>)}</select></Field><Field label="Punto de muestreo"><input style={inputStyle} value={form.sampling_point} onChange={e => setForm({ ...form, sampling_point: e.target.value })} required /></Field><Field label="Linea"><select style={inputStyle} value={form.production_line_id} onChange={e => setForm({ ...form, production_line_id: e.target.value })}><option value="">Sin linea</option>{lines.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}><Field label="Vida util dias"><input type="number" style={inputStyle} value={form.useful_life_days} onChange={e => setForm({ ...form, useful_life_days: e.target.value })} /></Field><Field label="Umbral revision"><input type="number" style={inputStyle} value={form.maintenance_threshold_days} onChange={e => setForm({ ...form, maintenance_threshold_days: e.target.value })} /></Field></div><Field label="Instalacion"><input type="date" style={inputStyle} value={form.installation_date} onChange={e => setForm({ ...form, installation_date: e.target.value })} /></Field><Actions onClose={onClose} label="Crear sensor" /></form></Modal>;
}

function Field({ label, children }) {
  return <label style={{ display: 'block', marginBottom: 12 }}><span style={{ display: 'block', fontSize: 11, color: '#64748B', fontWeight: 800, textTransform: 'uppercase', marginBottom: 5 }}>{label}</span>{children}</label>;
}

function Actions({ onClose, label }) {
  return <div style={{ display: 'flex', gap: 10, marginTop: 14 }}><button type="button" onClick={onClose} style={{ flex: 1, padding: 11, borderRadius: 8, border: '1.5px solid var(--border-default)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontWeight: 700 }}>Cancelar</button><button className="btn-primary" style={{ flex: 2 }} type="submit">{label}</button></div>;
}

function Modal({ title, children, onClose }) {
  return <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9000 }}><div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg-surface)', borderRadius: 14, padding: 24, width: 'min(480px, calc(100vw - 32px))', boxShadow: '0 24px 64px rgba(0,0,0,0.18)' }}><div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 18 }}><h3 style={{ margin: 0, fontSize: 17, color: 'var(--text-primary)' }}>{title}</h3><button onClick={onClose} style={{ border: 0, background: 'transparent', fontFamily: 'Material Symbols Outlined', fontSize: 22, cursor: 'pointer' }}>close</button></div>{children}</div></div>;
}
