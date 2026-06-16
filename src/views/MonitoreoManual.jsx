import { useState, useRef, useEffect } from 'react';

const CustomSelect = ({ value, options, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%', marginTop: '10px' }}>
      <div
        className="manual-input"
        onClick={() => setIsOpen(prev => !prev)}
        style={{
          width: '100%',
          height: '36px',
          fontSize: '12px',
          padding: '0 8px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: 'var(--bg-input)',
          color: 'var(--text-primary)',
          border: '1px solid var(--border-default)',
          borderRadius: '4px',
          cursor: 'pointer',
          boxSizing: 'border-box',
          userSelect: 'none',
          minWidth: 0,
          overflow: 'hidden'
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: '4px' }}>{value}</span>
      </div>

      {isOpen && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            position: 'absolute',
            top: 'calc(100% + 2px)',
            left: 0,
            width: '100%',
            zIndex: 200,
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '8px',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.18)',
            border: '1px solid var(--border-color, #e2e8f0)',
            padding: '4px 0',
            overflow: 'hidden'
          }}
        >
          {options.map(opt => (
            <button
              key={opt}
              className="dropdown-item"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(opt);
                setIsOpen(false);
              }}
              style={{ fontSize: '12px', textAlign: 'left', padding: '8px 12px', width: '100%', boxSizing: 'border-box' }}
            >
              {opt}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const MonitoreoManualView = ({ onAutorizar, activeSession, onEvaluar, baselineData }) => {
  const [ph, setPh] = useState('');
  const [temp, setTemp] = useState('');
  const [tds, setTds] = useState('');
  const [oxi, setOxi] = useState('');
  const [coagulanteAmount, setCoagulanteAmount] = useState('');
  const [coagulanteType, setCoagulanteType] = useState('Policloruro de Aluminio (PAC)');
  const [floculanteAmount, setFloculanteAmount] = useState('');
  const [floculanteType, setFloculanteType] = useState('PAM Aniónico (Poliacrilamida)');

  useEffect(() => {
    if (activeSession) {
      // POST-TREATMENT Mode: Clear the inputs so the user can enter final readings.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPh('');
      setTemp('');
      setTds('');
      setOxi('');
    } else if (baselineData) {
      // ITERATION Mode: Carry over the latest readings as the new baseline
      setPh(baselineData.ph || '');
      setTemp(baselineData.temp || '');
      setTds(baselineData.tds || '');
      setOxi(baselineData.oxi || '');
      setCoagulanteAmount('');
      setFloculanteAmount('');
    }
  }, [activeSession, baselineData]);

  const isPostMode = !!activeSession;

  return (
    <div className="card" style={{ padding: '24px', borderRadius: '16px', backgroundColor: 'var(--bg-input)', color: 'var(--text-primary)', border: '1px solid var(--border-default)', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03)' }}>
      {/* SECTION 1 - INGRESO MANUAL DE DATOS */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 'bold', color: 'var(--primary-blue)', letterSpacing: '0.5px', margin: 0 }}>
            {isPostMode ? 'Ingreso Manual de Datos (Post-Tratamiento)' : 'Ingreso Manual de Datos (Iniciales)'}
          </h3>
          {isPostMode && (
            <span style={{ fontSize: '10px', fontWeight: 600, background: '#DBEAFE', color: '#1E40AF', padding: '2px 8px', borderRadius: '12px', textTransform: 'uppercase' }}>
              Sesión #{activeSession.id}
            </span>
          )}
        </div>

        <div className="manual-sensors-grid">
          {/* pH Input Card */}
          <div className="sensor-card" style={{ alignItems: 'center' }}>
            <div className="sensor-header" style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', width: '100%' }}>
              <span className="sensor-label" style={{ margin: 0 }}>pH</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', width: '100%', margin: '8px 0', justifyContent: 'center' }}>
              <input
                type="number"
                step="0.1"
                className="manual-input"
                style={{ width: '100%', height: '40px', fontSize: '18px', marginTop: '0', textAlign: 'center' }}
                value={ph}
                onChange={e => setPh(e.target.value)}
                placeholder="Ej. 7.2"
              />
            </div>
            <div className="sensor-unit" style={{ fontSize: '12px', color: 'var(--slate-light)' }}>pH</div>
          </div>

          {/* TEMP Input Card */}
          <div className="sensor-card" style={{ alignItems: 'center' }}>
            <div className="sensor-header" style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', width: '100%' }}>
              <span className="sensor-label" style={{ margin: 0 }}>TEMP</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', width: '100%', margin: '8px 0', justifyContent: 'center' }}>
              <input
                type="number"
                step="0.1"
                className="manual-input"
                style={{ width: '100%', height: '40px', fontSize: '18px', marginTop: '0', textAlign: 'center' }}
                value={temp}
                onChange={e => setTemp(e.target.value)}
                placeholder="Ej. 24.5"
              />
            </div>
            <div className="sensor-unit" style={{ fontSize: '12px', color: 'var(--slate-light)' }}>°C</div>
          </div>

          {/* TDS Input Card */}
          <div className="sensor-card" style={{ alignItems: 'center' }}>
            <div className="sensor-header" style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', width: '100%' }}>
              <span className="sensor-label" style={{ margin: 0 }}>TDS</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', width: '100%', margin: '8px 0', justifyContent: 'center' }}>
              <input
                type="number"
                step="1"
                className="manual-input"
                style={{ width: '100%', height: '40px', fontSize: '18px', marginTop: '0', textAlign: 'center' }}
                value={tds}
                onChange={e => setTds(e.target.value)}
                placeholder="Ej. 120"
              />
            </div>
            <div className="sensor-unit" style={{ fontSize: '12px', color: 'var(--slate-light)' }}>ppm</div>
          </div>

          {/* OXI Input Card */}
          <div className="sensor-card" style={{ alignItems: 'center' }}>
            <div className="sensor-header" style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', width: '100%' }}>
              <span className="sensor-label" style={{ margin: 0 }}>OXI</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', width: '100%', margin: '8px 0', justifyContent: 'center' }}>
              <input
                type="number"
                step="0.1"
                className="manual-input"
                style={{ width: '100%', height: '40px', fontSize: '18px', marginTop: '0', textAlign: 'center' }}
                value={oxi}
                onChange={e => setOxi(e.target.value)}
                placeholder="Ej. 6.5"
              />
            </div>
            <div className="sensor-unit" style={{ fontSize: '12px', color: 'var(--slate-light)' }}>mg/L</div>
          </div>
        </div>
      </div>

      {/* SECTION 2 - DOSIFICACIÓN ACTUAL */}
      {!isPostMode && (
        <div style={{ borderTop: '1px solid var(--border-default)', paddingTop: '24px', marginBottom: '24px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 'bold', color: 'var(--primary-blue)', letterSpacing: '0.5px', margin: 0, marginBottom: '20px' }}>Dosificación Actual</h3>
          <div className="sensor-grid">
            {/* Coagulante Input */}
            <div className="sensor-card" style={{ alignItems: 'center' }}>
              <div className="sensor-header" style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', width: '100%' }}>
                <span className="sensor-label" style={{ margin: 0 }}>Coagulante</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', width: '100%', margin: '8px 0', justifyContent: 'center' }}>
                <input
                  type="number"
                  step="0.1"
                  className="manual-input"
                  style={{ width: '100%', height: '40px', fontSize: '18px', marginTop: '0', textAlign: 'center' }}
                  value={coagulanteAmount}
                  onChange={e => setCoagulanteAmount(e.target.value)}
                  placeholder="Ej. 15"
                />
              </div>
              <div className="sensor-unit" style={{ fontSize: '12px', color: 'var(--slate-light)' }}>mg/L</div>
              <CustomSelect
                value={coagulanteType}
                onChange={setCoagulanteType}
                options={[
                  'Policloruro de Aluminio (PAC)',
                  'Sulfato de Aluminio',
                  'Cloruro Férrico'
                ]}
              />
            </div>

            {/* Floculante Input */}
            <div className="sensor-card" style={{ alignItems: 'center' }}>
              <div className="sensor-header" style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', width: '100%' }}>
                <span className="sensor-label" style={{ margin: 0 }}>Floculante</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', width: '100%', margin: '8px 0', justifyContent: 'center' }}>
                <input
                  type="number"
                  step="0.1"
                  className="manual-input"
                  style={{ width: '100%', height: '40px', fontSize: '18px', marginTop: '0', textAlign: 'center' }}
                  value={floculanteAmount}
                  onChange={e => setFloculanteAmount(e.target.value)}
                  placeholder="Ej. 1.5"
                />
              </div>
              <div className="sensor-unit" style={{ fontSize: '12px', color: 'var(--slate-light)' }}>ppm</div>
              <CustomSelect
                value={floculanteType}
                onChange={setFloculanteType}
                options={[
                  'PAM Aniónico (Poliacrilamida)',
                  'PAM Catiónico',
                  'PAM No Iónico',
                  'Polímero adicional'
                ]}
              />
            </div>
          </div>
        </div>
      )}

      {isPostMode && activeSession?.dosing?.length > 0 && (
        <div style={{ borderTop: '1px solid var(--border-default)', paddingTop: '24px', marginBottom: '24px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 'bold', color: 'var(--primary-blue)', letterSpacing: '0.5px', margin: 0, marginBottom: '12px' }}>Dosificación Aplicada en este Ciclo</h3>
          <div style={{ fontSize: '13px', color: 'var(--slate-light)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {activeSession.dosing.map((d, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="material-symbols-outlined" style={{ fontSize: '16px', color: 'var(--primary-blue)' }}>science</span>
                <span>{d.chemical_name}: <strong style={{ color: 'var(--primary-blue)' }}>{d.dose_mgl} {d.unit}</strong></span>
              </div>
            ))}
          </div>
        </div>
      )}

      <button
        className="btn-primary"
        onClick={() => {
          if (isPostMode) {
            onEvaluar({ ph, temp, tds, oxi });
          } else {
            onAutorizar({
              ph,
              temp,
              tds,
              oxi,
              coagulanteType,
              coagulanteAmount,
              floculanteType,
              floculanteAmount,
              mode: 'manual'
            });
          }
        }}
        disabled={!ph || !temp || !tds || !oxi}
        style={{ width: '100%', maxWidth: '100%' }}
      >
        {isPostMode ? 'REGISTRAR Y EVALUAR RESULTADOS' : 'APLICAR DOSIFICACIÓN'}
      </button>
    </div>
  );
};
