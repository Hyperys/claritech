import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { evaluateTurbidityImpact, getActiveTurbidityImpact, reviewTurbidityImpact } from '../db';

const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: '1.5px solid #E5E7EB', borderRadius: 8, fontSize: 13, fontFamily: 'inherit' };

export function ImpactoTurbidezView() {
  const { user } = useAuth();
  const canReview = ['gerente', 'superusuario', 'administrativo'].includes(user?.role);
  const [impact, setImpact] = useState(null);
  const [message, setMessage] = useState('');
  const [review, setReview] = useState('');
  const [form, setForm] = useState({ ph: '7.9', temp: '28', tds: '920', od: '3.6', base_coagulant_mgl: '35', monthly_volume_m3: '25000', chemical_cost_per_kg: '48' });

  const load = async () => setImpact(await getActiveTurbidityImpact());
  useEffect(() => { load(); }, []);

  const evaluate = async (e) => {
    e.preventDefault();
    setMessage('');
    try {
      const data = await evaluateTurbidityImpact({
        ph: Number(form.ph), temp: Number(form.temp), tds: Number(form.tds), od: Number(form.od),
        base_coagulant_mgl: Number(form.base_coagulant_mgl),
        monthly_volume_m3: Number(form.monthly_volume_m3),
        chemical_cost_per_kg: Number(form.chemical_cost_per_kg),
      });
      if (data?.active) setImpact(data);
      else setMessage(data.message || 'Sin ficha activa');
    } catch (err) {
      setMessage(err.message);
    }
  };

  const markReviewed = async () => {
    await reviewTurbidityImpact(impact.id, review);
    setImpact(null);
    setReview('');
    setMessage('Ficha marcada como revisada');
  };

  return (
    <div style={{ padding: 24, maxWidth: 1120, margin: '0 auto', fontFamily: "'Inter', sans-serif" }}>
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ fontSize: 22, margin: 0, color: '#0F172A' }}>Impacto de Turbidez Alta</h1>
        <p style={{ fontSize: 13, color: '#64748B', margin: '4px 0 0' }}>Ficha ejecutiva para estimar impacto economico, regulatorio y de salud publica</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 0.85fr) minmax(420px, 1.4fr)', gap: 16, alignItems: 'start' }}
        className="impacto-grid">
        <form onSubmit={evaluate} className="card" style={{ padding: 18 }}>
          <h3 style={{ margin: '0 0 14px', fontSize: 15, color: '#0F172A' }}>Evaluacion puntual</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}
            className="impacto-form-grid">
            {[
              ['ph', 'pH'], ['temp', 'Temp C'], ['tds', 'TDS ppm'], ['od', 'OD mg/L'],
              ['base_coagulant_mgl', 'Base mg/L'], ['monthly_volume_m3', 'Volumen m3/mes'],
            ].map(([key, label]) => <Field key={key} label={label}><input type="number" step="0.1" style={inputStyle} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} /></Field>)}
          </div>
          <Field label="Costo quimico por kg"><input type="number" step="0.1" style={inputStyle} value={form.chemical_cost_per_kg} onChange={e => setForm({ ...form, chemical_cost_per_kg: e.target.value })} /></Field>
          <button className="btn-primary" type="submit" style={{ width: '100%', marginTop: 6 }}>Generar ficha si aplica</button>
          {message && <div style={{ marginTop: 12, background: '#F8FAFC', border: '1px solid #E5E7EB', borderRadius: 8, padding: 10, color: '#64748B', fontSize: 13 }}>{message}</div>}
        </form>

        {impact ? <ImpactCard impact={impact} canReview={canReview} review={review} setReview={setReview} onReview={markReviewed} /> : (
          <div className="card" style={{ padding: 28, minHeight: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
            <div>
              <span className="material-symbols-outlined" style={{ fontSize: 42, color: '#94A3B8' }}>verified</span>
              <h3 style={{ margin: '8px 0 4px', color: '#0F172A' }}>Sin ficha activa</h3>
              <p style={{ margin: 0, color: '#64748B', fontSize: 13 }}>El sistema no tiene una condicion ejecutiva pendiente de revision.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ImpactCard({ impact, canReview, review, setReview, onReview }) {
  const indicators = Array.isArray(impact.affected_indicators) ? impact.affected_indicators.join(', ') : impact.affected_indicators;
  const money = Number(impact.monthly_extra_cost || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
  return (
    <div className="card" style={{ padding: 22, border: '1.5px solid #FCA5A5' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, marginBottom: 18 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20, color: '#991B1B' }}>Turbidez alta inferida</h2>
          <p style={{ margin: '5px 0 0', color: '#64748B', fontSize: 13 }}>Activada por parametros fuera de comportamiento esperado y TDS elevado. No se requiere interpretar modelos.</p>
        </div>
        <span style={{ height: 26, borderRadius: 16, padding: '4px 10px', background: '#FEF2F2', color: '#B91C1C', fontSize: 11, fontWeight: 800, border: '1px solid #FCA5A5' }}>Activa</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 16 }}
        className="impacto-metrics">
        <Metric label="Dosis estimada" value={`${impact.estimated_coagulant_min}-${impact.estimated_coagulant_max} mg/L`} />
        <Metric label="Incremento" value={`${impact.increase_percent}%`} />
        <Metric label="Sobrecosto mes" value={money} />
      </div>

      <Section icon="payments" title="Impacto Economico">
        La condicion actual del agua cruda requiere una dosificacion de coagulante estimada entre {impact.estimated_coagulant_min} y {impact.estimated_coagulant_max} mg/L, lo que representa un incremento del {impact.increase_percent}% respecto al consumo base. Proyectado al mes, equivale a un sobrecosto aproximado de {money} en insumos quimicos.
      </Section>
      <Section icon="gavel" title="Riesgo Regulatorio">
        Los parametros actuales se encuentran fuera de los limites operativos esperados en los indicadores {indicators}. Esto expone a la planta a observaciones de auditoria y posibles sanciones en caso de inspeccion. Se recomienda documentar las acciones correctivas tomadas.
      </Section>
      <Section icon="health_and_safety" title="Impacto en Salud Publica">
        Una turbidez elevada reduce la efectividad de los procesos de desinfeccion. Si el agua no es corregida antes de su distribucion, existe riesgo potencial de presencia de microorganismos patogenos en la red. Se recomienda suspender la distribucion hasta confirmar correccion.
      </Section>

      {canReview && (
        <div style={{ marginTop: 16, borderTop: '1px solid #E5E7EB', paddingTop: 16 }}>
          <Field label="Observacion de cierre"><textarea style={{ ...inputStyle, minHeight: 74 }} value={review} onChange={e => setReview(e.target.value)} placeholder="Accion correctiva, seguimiento o evidencia..." /></Field>
          <button className="btn-primary" style={{ width: '100%' }} onClick={onReview}>Marcar como revisada</button>
        </div>
      )}
    </div>
  );
}

function Metric({ label, value }) {
  return <div style={{ background: '#F8FAFC', border: '1px solid #E5E7EB', borderRadius: 8, padding: 12 }}><div style={{ color: '#0F172A', fontSize: 17, fontWeight: 850 }}>{value}</div><div style={{ color: '#64748B', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', marginTop: 3 }}>{label}</div></div>;
}

function Section({ icon, title, children }) {
  return <div style={{ border: '1px solid #E5E7EB', borderRadius: 8, padding: 14, marginTop: 10 }}><div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#164059', fontSize: 13, fontWeight: 850, marginBottom: 7 }}><span className="material-symbols-outlined" style={{ fontSize: 19 }}>{icon}</span>{title}</div><p style={{ margin: 0, color: '#334155', fontSize: 13, lineHeight: 1.55 }}>{children}</p></div>;
}

function Field({ label, children }) {
  return <label style={{ display: 'block', marginBottom: 12 }}><span style={{ display: 'block', fontSize: 11, color: '#64748B', fontWeight: 800, textTransform: 'uppercase', marginBottom: 5 }}>{label}</span>{children}</label>;
}
