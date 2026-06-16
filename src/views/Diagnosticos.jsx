import { useState } from 'react';
import { DiagnosticosTab } from './DiagnosticosTab';
import { MantenimientoSensoresView } from './MantenimientoSensores';

const TABS = [
  { id: 'diagnosticos', label: 'Diagnósticos' },
  { id: 'sensores', label: 'Sensores' },
];

export const DiagnosticosView = () => {
  const [activeTab, setActiveTab] = useState('diagnosticos');

  return (
    <div>
      <div style={{
        display: 'flex', gap: 4, marginBottom: 20, borderBottom: '1px solid var(--border-default)',
        paddingBottom: 0,
      }}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)} style={{
            padding: '10px 20px', fontSize: 14, fontWeight: activeTab === t.id ? 700 : 500,
            color: activeTab === t.id ? 'var(--primary-blue)' : 'var(--text-secondary)', border: 'none',
            background: 'none', cursor: 'pointer', fontFamily: 'inherit',
            borderBottom: activeTab === t.id ? '3px solid var(--primary-blue)' : '3px solid transparent',
            marginBottom: -1, transition: 'all 0.15s',
          }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: 'middle', marginRight: 6 }}>
              {t.id === 'diagnosticos' ? 'monitor_heart' : 'sensors'}
            </span>
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'diagnosticos' && <DiagnosticosTab />}
      {activeTab === 'sensores' && <MantenimientoSensoresView />}
    </div>
  );
};
