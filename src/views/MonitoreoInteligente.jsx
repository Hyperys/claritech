import React, { useState } from 'react';
import { getPipelinePrediction } from '../db';

const CONFIANZA_COLOR = { alta: '#10B981', media: '#F59E0B', baja: '#EF4444' };
const CONFIANZA_LABEL = { alta: 'Alta', media: 'Media', baja: 'Baja' };

const RecommendationCard = ({ title, rec, isSelected, onSelect }) => {
  return (
    <div
      onClick={onSelect}
      className={`rec-card${isSelected ? ' selected' : ''}`}
    >
      {isSelected && <div className="rec-check">✓</div>}

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
        <span className="rec-card-label">{title}</span>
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
          <span className="rec-badge-nm">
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
            <div className="rec-field-label">Coagulante</div>
            <div className="rec-field-name">
              {rec.coagulanteLabel || rec.coagulante || 'PAC'}
            </div>
            <div className="rec-field-value">
              {rec.dosisCoag} <span className="rec-field-unit">mg/L</span>
            </div>
          </div>

          {/* Floculante */}
          <div style={{ marginBottom: '12px' }}>
            <div className="rec-field-label">Floculante</div>
            <div className="rec-field-name">
              {rec.floculanteLabel || rec.floculante || 'PAM'}
            </div>
            <div className="rec-field-value">
              {rec.dosisFloc} <span className="rec-field-unit">ppm</span>
            </div>
          </div>

          {/* Alertas */}
          {(rec.alertaPh || rec.alertaOd) && (
            <div className="rec-alert-divider">
              {rec.alertaPh && <div className="rec-alert-banner ph">{rec.alertaPh}</div>}
              {rec.alertaOd && <div className="rec-alert-banner od">{rec.alertaOd}</div>}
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
  const [potabilidad, setPotabilidad] = useState(null);
  const [anomalia, setAnomalia]       = useState(null);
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
      setPotabilidad(null);
      setAnomalia(null);
      setSelected(null);
      setIsFetching(false);
    }, 800);
  };

  const handleObtenerRecomendacion = () => {
    if (!canRecommend) return;
    setIsFetching(true);
    setSelected(null);
    setTreeRec(null);
    setMlpRec(null);
    setPotabilidad(null);
    setAnomalia(null);

    // Call the beautiful TubeOverlay animation in App.jsx for 3.5 seconds
    if (onShowOverlay) onShowOverlay(3500);

    // Delay results slightly longer to let animation play
    setTimeout(async () => {
      try {
        const ph   = parseFloat(data.ph);
        const temp = parseFloat(data.temp);
        const tds  = parseFloat(data.tds);
        const od   = parseFloat(data.oxi);

        const resp = await getPipelinePrediction({ ph, temp, tds, od });

        setTreeRec(resp.tree);
        setMlpRec(resp.mlp);
        setPotabilidad(resp.potabilidad);
        setAnomalia(resp.anomalia);
      } catch (err) {
        console.error('Error fetching prediction:', err);
        alert('Error al obtener la recomendación de IA: ' + err.message);
      } finally {
        setIsFetching(false);
      }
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

      {/* ── Card Seguridad y Calidad del Agua (Potabilidad & Anomalías) ── */}
      {(potabilidad || anomalia) && (
        <div className="card" style={{ padding: '20px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 'bold', color: 'var(--primary-blue)', textTransform: 'uppercase', letterSpacing: '0.5px', margin: 0, marginBottom: '16px' }}>
            Diagnóstico de Seguridad y Potabilidad (Edge AI)
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            {/* Potabilidad Card */}
            {potabilidad && (
              <div className={`potability-card${potabilidad.es_potable ? ' apta' : ' no-apta'}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="material-symbols-outlined" style={{ color: potabilidad.es_potable ? 'var(--jade-green)' : 'var(--red-alert)' }}>
                    {potabilidad.es_potable ? 'water_drop' : 'warning'}
                  </span>
                  <span className="rec-card-label">Clasificación de Potabilidad</span>
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: potabilidad.es_potable ? 'var(--jade-green)' : 'var(--red-alert)' }}>
                  {potabilidad.es_potable ? 'APTA PARA CONSUMO' : 'NO APTA / TRATAR AGUA'}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>
                  {potabilidad.mensaje_potabilidad}
                </div>
                <div className="card-divider">
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    <span>Probabilidad de Potabilidad</span>
                    <span style={{ fontWeight: 600 }}>{(potabilidad.probabilidad_potable * 100).toFixed(1)}%</span>
                  </div>
                  <div className="progress-track">
                    <div className={`progress-fill${potabilidad.es_potable ? ' apta' : ' no-apta'}`}
                      style={{ width: `${potabilidad.probabilidad_potable * 100}%` }} />
                  </div>
                </div>
              </div>
            )}

            {/* Anomalias Card */}
            {anomalia && (
              <div className={`anomaly-card${anomalia.anomalia_detectada ? ' anomaly' : ' normal'}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="material-symbols-outlined" style={{ color: anomalia.anomalia_detectada ? 'var(--amber)' : 'var(--jade-green)' }}>
                    {anomalia.anomalia_detectada ? 'error_outline' : 'check_circle_outline'}
                  </span>
                  <span className="rec-card-label">Detección de Anomalías (Autoencoder)</span>
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: anomalia.anomalia_detectada ? 'var(--amber)' : 'var(--jade-green)' }}>
                  {anomalia.anomalia_detectada ? 'LECTURA ANÓMALA' : 'COMPORTAMIENTO NORMAL'}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>
                  {anomalia.mensaje_anomalia}
                </div>
                {anomalia.anomalia_detectada && anomalia.variables_sospechosas && anomalia.variables_sospechosas.length > 0 && (
                  <div className="anomaly-detail">
                    <strong>Variables sospechosas:</strong> {anomalia.variables_sospechosas.join(', ')}
                  </div>
                )}
                <div className="card-divider" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-secondary)' }}>
                  <span>Error de Reconstrucción (MSE)</span>
                  <span style={{ fontWeight: 600 }}>{anomalia.error_reconstruccion?.toFixed(4)} <span style={{ fontWeight: 400, color: 'var(--text-secondary)' }}>/ umbral {anomalia.umbral_anomalia?.toFixed(4)}</span></span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
};
