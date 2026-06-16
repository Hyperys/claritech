import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { getCroquis, saveCroquis, getPuntosMuestreo, getPuntoMuestreo } from '../db';

const PIN_COLORS = {
  ok: '#059669',
  warning: '#F59E0B',
  alert: '#DC2626',
  nosignal: '#94A3B8',
};

function determinePinStatus(punto, puntosData) {
  const info = puntosData?.find(p => p.id === punto.puntoId);
  if (!info || !info.ultima_lectura) return 'nosignal';
  if (info.anomalia_activa) return 'alert';
  if (info.alerta) return 'warning';
  return 'ok';
}

function PanelLateral({ punto, onClose }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!punto) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    getPuntoMuestreo(punto.puntoId)
      .then(setDetail)
      .catch(() => setDetail(null))
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [punto?.puntoId]);

  if (!punto) return null;

  return (
    <div style={{
      width: '100%', background: 'var(--bg-surface)', borderRadius: 10, border: '1px solid var(--border-default)',
      padding: 20, overflowY: 'auto', maxHeight: 500,
      boxShadow: '-4px 0 12px rgba(0,0,0,0.06)',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--carbon-dark)' }}>
          Punto #{punto.numero}
        </h3>
        <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: '#94A3B8' }}>✕</button>
      </div>

      {loading && <p style={{ color: '#94A3B8', fontSize: 13 }}>Cargando...</p>}

      {detail && (
        <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
          <div style={{ marginBottom: 12 }}><strong style={{ color: 'var(--slate-blue)' }}>Nombre:</strong> {detail.nombre}</div>
          <div style={{ marginBottom: 12 }}><strong style={{ color: 'var(--slate-blue)' }}>Línea:</strong> {detail.linea}</div>
          <div style={{ marginBottom: 12 }}><strong style={{ color: 'var(--slate-blue)' }}>Estado:</strong> {detail.estado}</div>

          {detail.sensores && (
            <div style={{ marginBottom: 12 }}>
              <strong style={{ color: 'var(--slate-blue)', display: 'block', marginBottom: 8 }}>Sensores:</strong>
              {detail.sensores.map((s, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border-default)' }}>
                  <span>{s.nombre}</span>
                  <span style={{ fontWeight: 600 }}>{s.valor} {s.unidad}</span>
                </div>
              ))}
            </div>
          )}

          {detail.ultima_dosificacion && (
            <div style={{ marginBottom: 12 }}>
              <strong style={{ color: 'var(--slate-blue)', display: 'block', marginBottom: 4 }}>Última dosificación:</strong>
              <div style={{ background: 'var(--bg-muted)', padding: 8, borderRadius: 6, fontSize: 12 }}>
                {detail.ultima_dosificacion}
              </div>
            </div>
          )}

          {detail.ultimo_ticket && (
            <div style={{ marginBottom: 12 }}>
              <strong style={{ color: 'var(--slate-blue)', display: 'block', marginBottom: 4 }}>Último ticket:</strong>
              <div style={{ background: 'rgba(251, 191, 36, 0.15)', color: 'var(--amber)', border: '1px solid rgba(251, 191, 36, 0.3)', padding: 8, borderRadius: 6, fontSize: 12 }}>
                #{detail.ultimo_ticket.id} — {detail.ultimo_ticket.estado}
              </div>
            </div>
          )}
        </div>
      )}

      {!loading && !detail && (
        <p style={{ color: '#94A3B8', fontSize: 13 }}>Sin datos disponibles</p>
      )}
    </div>
  );
}

function ToolbarEditor({ activeTool, onSelectTool, onSave, saving }) {
  const tools = [
    { id: 'select', label: 'Seleccionar', icon: 'touch_app' },
    { id: 'rect', label: 'Rectángulo', icon: 'rectangle' },
    { id: 'line', label: 'Línea', icon: 'show_chart' },
    { id: 'text', label: 'Texto', icon: 'text_fields' },
    { id: 'pin', label: 'Pin', icon: 'pin_drop' },
  ];

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 6, padding: 12, background: 'var(--bg-surface)',
      borderRadius: 10, border: '1px solid var(--border-default)', width: 48, alignItems: 'center',
    }}>
      {tools.map(t => (
        <button key={t.id} onClick={() => onSelectTool(t.id)} title={t.label} style={{
          width: 36, height: 36, borderRadius: 8, border: activeTool === t.id ? '2px solid var(--carbon-dark)' : '1px solid var(--border-default)',
          background: activeTool === t.id ? 'var(--water-blue)' : 'var(--bg-surface)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: activeTool === t.id ? 'var(--carbon-dark)' : 'var(--text-secondary)', transition: 'all 0.15s',
        }}>
          <span className="material-symbols-outlined" style={{ fontSize: 20 }}>{t.icon}</span>
        </button>
      ))}
      <div style={{ height: 1, width: '100%', background: 'var(--border-default)', margin: '4px 0' }} />
      <button onClick={onSave} disabled={saving} title="Guardar plano" style={{
        width: 36, height: 36, borderRadius: 8, border: 'none',
        background: 'var(--btn-primary-bg)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'var(--btn-primary-text)', opacity: saving ? 0.6 : 1, fontWeight: 700,
      }}>
        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>save</span>
      </button>
    </div>
  );
}

let pinCounter = 1;

export const CroquisView = () => {
  const { user } = useAuth();
  const role = user?.role;
  const canEdit = role === 'gerente' || role === 'superusuario';

  const [plano, setPlano] = useState(null);
  const [puntosData, setPuntosData] = useState([]);
  const [mode, setMode] = useState('view');
  const [selectedPin, setSelectedPin] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  // Editor state
  const [activeTool, setActiveTool] = useState('select');
  const [elementos, setElementos] = useState([]);
  const [selectedElement, setSelectedElement] = useState(null);
  const [dragging, setDragging] = useState(null);
  const [drawing, setDrawing] = useState(null);

  const svgRef = useRef(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [croquisRes, puntos] = await Promise.all([
          getCroquis().catch(() => ({ plano: null })),
          getPuntosMuestreo().catch(() => []),
        ]);
        if (croquisRes?.plano) {
          setPlano(croquisRes.plano);
          setElementos(croquisRes.plano.elementos || []);
        }
        setPuntosData(puntos);
      } catch (err) {
        console.warn('Error loading croquis:', err);
      }
      setLoading(false);
    })();
  }, []);

  const handleToggleEdit = () => {
    if (mode === 'view') {
      setMode('edit');
      setSelectedPin(null);
      pinCounter = Math.max(0, ...elementos.filter(e => e.tipo === 'pin').map(e => e.numero || 0)) + 1;
    } else {
      // Discard changes
      setElementos(plano?.elementos || []);
      setMode('view');
      setActiveTool('select');
      setSelectedElement(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const data = {
        nombre: plano?.nombre || 'Planta',
        width: plano?.width || 800,
        height: plano?.height || 600,
        elementos,
      };
      await saveCroquis(data);
      setPlano(prev => ({ ...prev, ...data }));
      setMode('view');
      setActiveTool('select');
      setSelectedElement(null);
    } catch (err) {
      alert('Error al guardar: ' + err.message);
    }
    setSaving(false);
  };

  const handleSvgClick = (e) => {
    if (mode !== 'edit') return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (plano.width / rect.width);
    const y = (e.clientY - rect.top) * (plano.height / rect.height);

    if (activeTool === 'rect') {
      setDrawing({ tipo: 'rect', x, y, w: 0, h: 0, label: '', color: '#E5E7EB' });
    } else if (activeTool === 'line') {
      setDrawing({ tipo: 'line', x1: x, y1: y, x2: x, y2: y, strokeWidth: 3, color: 'var(--text-secondary)' });
    } else if (activeTool === 'text') {
      const content = prompt('Texto de la etiqueta:');
      if (content) {
        setElementos(prev => [...prev, { tipo: 'text', x, y, content }]);
      }
    } else if (activeTool === 'pin') {
      setElementos(prev => [...prev, { tipo: 'pin', x, y, puntoId: pinCounter, numero: pinCounter++, label: '' }]);
    } else {
      setSelectedElement(null);
    }
  };

  const handleSvgMouseMove = (e) => {
    if (!drawing || !svgRef.current) return;
    const svg = svgRef.current;
    const rect = svg.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (plano.width / rect.width);
    const y = (e.clientY - rect.top) * (plano.height / rect.height);

    if (drawing.tipo === 'rect') {
      setDrawing(prev => ({ ...prev, w: x - prev.x, h: y - prev.y }));
    } else if (drawing.tipo === 'line') {
      setDrawing(prev => ({ ...prev, x2: x, y2: y }));
    }
  };

  const handleSvgMouseUp = () => {
    if (!drawing) return;
    if (drawing.tipo === 'rect' && (Math.abs(drawing.w) > 5 || Math.abs(drawing.h) > 5)) {
      setElementos(prev => [...prev, { ...drawing, x: drawing.w >= 0 ? drawing.x : drawing.x + drawing.w, y: drawing.h >= 0 ? drawing.y : drawing.y + drawing.h, w: Math.abs(drawing.w), h: Math.abs(drawing.h) }]);
    } else if (drawing.tipo === 'line') {
      setElementos(prev => [...prev, drawing]);
    }
    setDrawing(null);
  };

  const handleElementMouseDown = (e, el, i) => {
    if (mode !== 'edit' || activeTool !== 'select') return;
    e.stopPropagation();
    setSelectedElement(i);
    setDragging({ index: i, startX: e.clientX, startY: e.clientY, origEl: { ...el } });
  };

  const handleSvgMouseMoveDrag = (e) => {
    if (!dragging || !svgRef.current) return;
    const svg = svgRef.current;
    const rect = svg.getBoundingClientRect();
    const dx = (e.clientX - dragging.startX) * (plano.width / rect.width);
    const dy = (e.clientY - dragging.startY) * (plano.height / rect.height);

    setElementos(prev => {
      const next = [...prev];
      const el = { ...next[dragging.index] };
      const orig = dragging.origEl;
      if (el.tipo === 'rect' || el.tipo === 'text' || el.tipo === 'pin') {
        el.x = orig.x + dx;
        el.y = orig.y + dy;
      } else if (el.tipo === 'line') {
        el.x1 = orig.x1 + dx; el.y1 = orig.y1 + dy;
        el.x2 = orig.x2 + dx; el.y2 = orig.y2 + dy;
      }
      next[dragging.index] = el;
      return next;
    });
  };

  const handleSvgMouseUpDrag = () => {
    setDragging(null);
  };

  const handleDeleteSelected = () => {
    if (selectedElement === null || selectedElement === undefined) return;
    if (!window.confirm('¿Eliminar este elemento?')) return;
    setElementos(prev => prev.filter((_, i) => i !== selectedElement));
    setSelectedElement(null);
  };

  const containerStyle = {
    display: 'flex', gap: 12, minHeight: 500,
    position: 'relative',
  };

  const canvasStyle = {
    flex: 1, minWidth: 0,
    cursor: mode === 'edit' && activeTool !== 'select' ? 'crosshair' : 'default',
    position: 'relative',
  };

  // eslint-disable-next-line no-unused-vars
  const mobilePanelStyle = {
    width: '100%', background: 'var(--bg-surface)', borderRadius: 10, border: '1px solid var(--border-default)',
    padding: 20, overflowY: 'auto', maxHeight: 400,
  };

  if (loading) {
    return <div style={{ padding: '40px 0', textAlign: 'center', color: '#94A3B8' }}>Cargando plano...</div>;
  }

  const currentElementos = mode === 'edit' ? elementos : (plano?.elementos || []);

  return (
    <div style={{ padding: '0 0 20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--carbon-dark)', margin: 0 }}>
          Planta {plano?.nombre || '—'}
        </h2>
        <div style={{ display: 'flex', gap: 8 }}>
          {canEdit && (
            <button onClick={handleToggleEdit} style={{
              padding: '8px 20px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer',
              background: mode === 'edit' ? 'var(--red-alert)' : 'var(--btn-primary-bg)',
              color: mode === 'edit' ? 'var(--text-on-primary)' : 'var(--btn-primary-text)',
              border: 'none', fontFamily: 'inherit',
            }}>
              {mode === 'edit' ? 'Cancelar edición' : 'Editar plano'}
            </button>
          )}
        </div>
      </div>

      <div style={containerStyle} className="croquis-container">
        {mode === 'edit' && (
          <div className="croquis-toolbar-wrap">
            <ToolbarEditor activeTool={activeTool} onSelectTool={setActiveTool} onSave={handleSave} saving={saving} />
          </div>
        )}

        <div style={canvasStyle} className="croquis-canvas-wrap">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${plano?.width || 800} ${plano?.height || 600}`}
            style={{ width: '100%', height: 'auto', background: 'var(--bg-surface)', borderRadius: 10, border: '1px solid var(--border-default)' }}
            onClick={handleSvgClick}
            onMouseMove={(e) => { handleSvgMouseMove(e); handleSvgMouseMoveDrag(e); }}
            onMouseUp={() => { handleSvgMouseUp(); handleSvgMouseUpDrag(); }}
          >
            <rect x={0} y={0} width={plano?.width || 800} height={plano?.height || 600} fill="var(--bg-muted)" />

            {currentElementos.map((el, i) => {
              const isSelected = selectedElement === i;
              if (el.tipo === 'rect') {
                return (
                  <g key={i} onMouseDown={(e) => handleElementMouseDown(e, el, i)}>
                    <rect x={el.x} y={el.y} width={el.w} height={el.h} fill={el.color || '#E5E7EB'} stroke={isSelected ? '#3B82F6' : '#D1D5DB'} strokeWidth={isSelected ? 2 : 1} rx={4} />
                    {el.label && <text x={el.x + 8} y={el.y + 20} fill="var(--text-primary)" fontSize={11} fontWeight={600} fontFamily="Inter, sans-serif">{el.label}</text>}
                  </g>
                );
              }
              if (el.tipo === 'line') {
                return <line key={i} x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2} stroke={isSelected ? '#3B82F6' : el.color || '#6B7280'} strokeWidth={(el.strokeWidth || 3) + (isSelected ? 2 : 0)} onMouseDown={(e) => handleElementMouseDown(e, el, i)} />;
              }
              if (el.tipo === 'text') {
                return <text key={i} x={el.x} y={el.y} fill={isSelected ? '#3B82F6' : 'var(--text-primary)'} fontSize={13} fontFamily="Inter, sans-serif" fontWeight={isSelected ? 700 : 400} onMouseDown={(e) => handleElementMouseDown(e, el, i)}>{el.content}</text>;
              }
              if (el.tipo === 'pin') {
                const color = mode === 'view' ? (determinePinStatus(el, puntosData) === 'ok' ? PIN_COLORS.ok : determinePinStatus(el, puntosData) === 'warning' ? PIN_COLORS.warning : determinePinStatus(el, puntosData) === 'alert' ? PIN_COLORS.alert : PIN_COLORS.nosignal) : '#3B82F6';
                return (
                  <g key={i} onClick={() => { if (mode === 'view') setSelectedPin(el); }} onMouseDown={(e) => { if (mode === 'edit') handleElementMouseDown(e, el, i); }} style={{ cursor: mode === 'view' ? 'pointer' : 'move' }}>
                    <circle cx={el.x} cy={el.y} r={12} fill={color} stroke={isSelected ? '#1D4ED8' : '#fff'} strokeWidth={2} />
                    <text x={el.x} y={el.y + 1} textAnchor="middle" dominantBaseline="central" fill="#fff" fontSize={10} fontWeight={700} fontFamily="Inter, sans-serif">{el.numero}</text>
                    {el.label && <text x={el.x} y={el.y - 16} textAnchor="middle" fill="var(--text-primary)" fontSize={10} fontFamily="Inter, sans-serif">{el.label}</text>}
                  </g>
                );
              }
              return null;
            })}

            {drawing && drawing.tipo === 'rect' && (
              <rect x={drawing.w >= 0 ? drawing.x : drawing.x + drawing.w} y={drawing.h >= 0 ? drawing.y : drawing.y + drawing.h} width={Math.abs(drawing.w)} height={Math.abs(drawing.h)} fill="rgba(59,130,246,0.1)" stroke="#3B82F6" strokeWidth={1} strokeDasharray="4 4" />
            )}
            {drawing && drawing.tipo === 'line' && (
              <line x1={drawing.x1} y1={drawing.y1} x2={drawing.x2} y2={drawing.y2} stroke="#3B82F6" strokeWidth={2} strokeDasharray="4 4" />
            )}
          </svg>

          {mode === 'edit' && selectedElement !== null && selectedElement < elementos.length && (
            <div style={{ marginTop: 8, padding: '8px 12px', background: 'var(--bg-muted)', borderRadius: 8, border: '1px solid var(--border-default)', fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ color: 'var(--slate-blue)' }}>Elemento: <strong>{elementos[selectedElement]?.tipo}</strong></span>
              <button onClick={handleDeleteSelected} style={{
                padding: '4px 12px', background: 'var(--red-alert)', color: 'var(--text-on-primary)', border: 'none', borderRadius: 6, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700,
              }}>Eliminar</button>
            </div>
          )}
        </div>

        {mode === 'view' && selectedPin && (
          <div className="croquis-panel-wrap">
            <PanelLateral punto={selectedPin} onClose={() => setSelectedPin(null)} />
          </div>
        )}
      </div>
    </div>
  );
};
