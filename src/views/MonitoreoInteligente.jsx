import React, { useState } from 'react';
import { runDecisionTree } from '../ai/decisionTree';
import { runMLP, getArbitroEstado } from '../ai/mlpModel';

const CONFIANZA_COLOR = { alta: '#10B981', media: '#F59E0B', baja: '#EF4444' };
const CONFIANZA_LABEL = { alta: 'Alta', media: 'Media', baja: 'Baja' };

const RecommendationCard = ({ title, rec, isSelected, onSelect }) => {
  const [isHovered, setIsHovered] = useState(false);
  
  return (
    <div
      onClick={onSelect}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        flex: 1,
        border: `2px solid ${isSelected ? 'var(--jade-green)' : (isHovered ? '#D1D5DB' : '#E5E7EB')}`,
        borderRadius: '12px',
        padding: '16px',
        background: isSelected ? '#F0FDF4' : '#F9FAFB',
        cursor: 'pointer',
        transform: isHovered && !isSelected ? 'translateY(-2px)' : 'translateY(0)',
        boxShadow: isHovered && !isSelected ? '0 4px 6px -1px rgba(0, 0, 0, 0.1)' : 'none',
        transition: 'all 0.2s',
        position: 'relative',
        minWidth: 0,
      }}
    >
      {isSelected && (
        <div style={{
          position: 'absolute', top: '10px', right: '10px',
          background: 'var(--jade-green)', color: 'white',
          borderRadius: '50%', width: '20px', height: '20px',
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px'
        }}>✓</div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary-blue)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {title}
        </span>
        {rec?.confianza && (
          <span style={{
            fontSize: '10px', fontWeight: 600,
            color: CONFIANZA_COLOR[rec.confianza],
            background: `${CONFIANZA_COLOR[rec.confianza]}20`,
            padding: '2px 6px', borderRadius: '8px', marginLeft: 'auto'
          }}>
            {CONFIANZA_LABEL[rec.confianza]}
          </span>
        )}
        {rec?.nMuestrasReales !== undefined && (
          <span style={{
            fontSize: '10px', fontWeight: 600, color: '#6B7280',
            background: '#F3F4F6', padding: '2px 6px', borderRadius: '8px', marginLeft: 'auto'
          }}>
            {rec.nMuestrasReales} muestras reales
          </span>
        )}
      </div>

      {!rec ? (
        <div style={{ fontSize: '12px', color: 'var(--slate-light)', fontStyle: 'italic', textAlign: 'center', padding: '16px 0' }}>
          Presiona "Obtener Recomendación"
        </div>
      ) : (
        <>
          {/* Coagulante */}
          <div style={{ marginBottom: '10px' }}>
            <div style={{ fontSize: '10px', color: '#9CA3AF', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Coagulante</div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#111827' }}>
              {rec.coagulanteLabel || rec.coagulante || 'PAC'}
            </div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--primary-blue)', lineHeight: 1.2 }}>
              {rec.dosisCoag} <span style={{ fontSize: '12px', fontWeight: 400, color: '#6B7280' }}>mg/L</span>
            </div>
          </div>

          {/* Floculante */}
          <div style={{ marginBottom: '12px' }}>
            <div style={{ fontSize: '10px', color: '#9CA3AF', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Floculante</div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#111827' }}>
              {rec.floculanteLabel || rec.floculante || 'PAM'}
            </div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--primary-blue)', lineHeight: 1.2 }}>
              {rec.dosisFloc} <span style={{ fontSize: '12px', fontWeight: 400, color: '#6B7280' }}>ppm</span>
            </div>
          </div>

          {/* Alertas */}
          {(rec.alertaPh || rec.alertaOd) && (
            <div style={{ borderTop: '1px solid #E5E7EB', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {rec.alertaPh && <div style={{ fontSize: '11px', color: '#B45309', background: '#FEF3C7', padding: '6px 8px', borderRadius: '6px' }}>{rec.alertaPh}</div>}
              {rec.alertaOd && <div style={{ fontSize: '11px', color: '#991B1B', background: '#FEE2E2', padding: '6px 8px', borderRadius: '6px' }}>{rec.alertaOd}</div>}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const MonitoreoInteligenteView = ({ onAutorizar, onShowOverlay }) => {
  const [isFetching, setIsFetching] = useState(false);
  const [data, setData] = useState({ ph: '', temp: '', tds: '', oxi: '' });
  const [treeRec,   setTreeRec]   = useState(null);
  const [mlpRec,    setMlpRec]    = useState(null);
  const [selected,  setSelected]  = useState(null); // 'tree' | 'mlp'

  const canRecommend = data.ph && data.temp && data.tds && data.oxi;

  // Simula lectura de sensores con valores realistas de Altamira, Tamaulipas
  const handleObtenerDatos = () => {
    setIsFetching(true);
    setTimeout(() => {
      // Rangos realistas para la región Altamira
      const randRange = (min, max, dec = 1) =>
        parseFloat((Math.random() * (max - min) + min).toFixed(dec));

      setData({
        ph:   String(randRange(6.8, 8.2)),
        temp: String(randRange(24.0, 31.0)),
        tds:  String(randRange(200, 450, 0)),
        oxi:  String(randRange(4.5, 8.5)),
      });
      setTreeRec(null);
      setMlpRec(null);
      setSelected(null);
      setIsFetching(false);
    }, 800);
  };

  const handleObtenerRecomendacion = () => {
    if (!canRecommend) return;
    setIsFetching(true);
    setSelected(null);

    // Call the beautiful TubeOverlay animation in App.jsx for 3.5 seconds
    if (onShowOverlay) onShowOverlay(3500);

    // Delay results slightly longer to let animation play
    setTimeout(() => {
      const ph   = parseFloat(data.ph);
      const temp = parseFloat(data.temp);
      const tds  = parseFloat(data.tds);
      const od   = parseFloat(data.oxi);

      const tree = runDecisionTree({ ph, temp, tds, od });
      const mlp  = runMLP({ ph, temp, tds, od }, { dosisCoag: tree.dosisCoag, dosisFloc: tree.dosisFloc });

      setTreeRec(tree);
      setMlpRec(mlp);
      setIsFetching(false);
    }, 3200);
  };

  const handleAutorizar = () => {
    if (!selected) return;
    const rec = selected === 'tree' ? treeRec : mlpRec;
    onAutorizar({
      ph:               data.ph,
      temp:             data.temp,
      tds:              data.tds,
      oxi:              data.oxi,
      coagulanteType:   rec.coagulanteLabel || rec.coagulanteType || 'Policloruro de Aluminio (PAC)',
      coagulanteAmount: String(rec.dosisCoag),
      floculanteType:   rec.floculanteLabel || rec.floculanteType || 'PAM Aniónico (Poliacrilamida)',
      floculanteAmount: String(rec.dosisFloc),
      mode:             'inteligente',
      modeloSeleccionado: selected === 'tree' ? 'arbol_decision' : 'mlp',
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

      {/* ── Card Sensores ── */}
      <div className="card" style={{ padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 'bold', color: 'var(--primary-blue)', textTransform: 'uppercase', letterSpacing: '0.5px', margin: 0 }}>
            Parámetros del Agua
          </h3>
          <button
            className="btn-refresh"
            onClick={handleObtenerDatos}
            disabled={isFetching}
          >
            {isFetching ? 'Obteniendo...' : 'Obtener Datos'}
          </button>
        </div>

        <div className="manual-sensors-grid">
          {[
            { label: 'pH',   key: 'ph',   unit: 'pH',   step: '0.1', placeholder: 'Ej. 7.2' },
            { label: 'TEMP', key: 'temp', unit: '°C',   step: '0.1', placeholder: 'Ej. 24.5' },
            { label: 'TDS',  key: 'tds',  unit: 'ppm',  step: '1',   placeholder: 'Ej. 120' },
            { label: 'OXI',  key: 'oxi',  unit: 'mg/L', step: '0.1', placeholder: 'Ej. 6.5' },
          ].map(({ label, key, unit, step, placeholder }) => (
            <div key={key} className="sensor-card" style={{ alignItems: 'center' }}>
              <div className="sensor-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
                <span className="sensor-label" style={{ margin: 0 }}>{label}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', width: '100%', margin: '8px 0', justifyContent: 'center' }}>
                <input
                  type="number"
                  step={step}
                  className="manual-input"
                  style={{ width: '100%', height: '40px', fontSize: '18px', marginTop: '0', textAlign: 'center' }}
                  value={data[key]}
                  onChange={e => setData(prev => ({ ...prev, [key]: e.target.value }))}
                  placeholder={placeholder}
                />
              </div>
              <div className="sensor-unit" style={{ fontSize: '12px', color: 'var(--slate-light)' }}>{unit}</div>
            </div>
          ))}
        </div>

        <button
          className="btn-primary"
          style={{ width: '100%', marginTop: '16px' }}
          onClick={handleObtenerRecomendacion}
          disabled={!canRecommend || isFetching}
        >
          {isFetching ? '⟳ Calculando recomendación...' : 'OBTENER RECOMENDACIÓN IA'}
        </button>
      </div>

      {/* ── Card Recomendaciones ── */}
      <div className="card" style={{ padding: '20px' }}>
        <h3 style={{ fontSize: '14px', fontWeight: 'bold', color: 'var(--primary-blue)', textTransform: 'uppercase', letterSpacing: '0.5px', margin: 0, marginBottom: '8px' }}>
          Recomendaciones de IA
        </h3>
        {(treeRec || mlpRec) && (
          <p style={{ fontSize: '12px', color: 'var(--slate-light)', margin: '0 0 14px' }}>
            Selecciona la recomendación que deseas autorizar
          </p>
        )}

        <div style={{ display: 'flex', gap: '12px' }}>
          <RecommendationCard
            title="Árbol de Decisión"
            rec={treeRec}
            isSelected={selected === 'tree'}
            onSelect={() => treeRec && setSelected('tree')}
          />
          <RecommendationCard
            title="Red Neuronal MLP"
            rec={mlpRec}
            isSelected={selected === 'mlp'}
            onSelect={() => mlpRec && setSelected('mlp')}
          />
        </div>

        {(treeRec || mlpRec) && (
          <button
            className="btn-primary"
            style={{ width: '100%', marginTop: '16px' }}
            onClick={handleAutorizar}
            disabled={!selected}
          >
            {selected
              ? `AUTORIZAR (${selected === 'tree' ? 'Árbol de Decisión' : 'MLP'})`
              : 'SELECCIONA UNA RECOMENDACIÓN PARA AUTORIZAR'}
          </button>
        )}
      </div>

    </div>
  );
};
