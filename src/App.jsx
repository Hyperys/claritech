import { useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { LoginView } from './views/Login';
import { UserManagementView } from './views/UserManagement';

import { Header } from './components/Header';
import { Splash } from './components/Splash';
import { TubeOverlay } from './components/TubeOverlay';
import { Modal } from './components/Modal';
import { BottomNav } from './components/BottomNav';

import { MonitoreoManualView } from './views/MonitoreoManual';
import { MonitoreoInteligenteView } from './views/MonitoreoInteligente';
import { HistorialView } from './views/Historial';
import { DiagnosticosView } from './views/Diagnosticos';
import { AuditLogView } from './views/AuditLogView';
import { IncidenciasView } from './views/IncidenciasView';
import { ImpactoTurbidezView } from './views/ImpactoTurbidez';
import { LineasProduccionView } from './views/LineasProduccion';
import { CroquisView } from './views/CroquisView';
import { ReportIncidentModal } from './components/ReportIncidentModal';

import {
  closeSession,
  getSessions,
  getSessionById,
  startTreatmentSessionTransaction,
} from './db';
import { registerJarraFeedback } from './db';

/* ── Role-based navigation config ───────────────────────────────────── */
const NAV_ITEMS_BY_ROLE = {
  operativo: [
    { id: 'manual',       label: 'Manual',       icon: 'tune' },
    { id: 'inteligente',  label: 'Inteligente',  icon: 'psychology' },
    { id: 'historial',    label: 'Historial',    icon: 'history' },
    { id: 'incidencias',  label: 'Incidencias',  icon: 'report' },
    { id: 'diagnosticos', label: 'Diagnósticos', icon: 'monitor_heart' },
    { id: 'croquis',      label: 'Planta',       icon: 'map' },
  ],
  administrativo: [
    { id: 'historial',    label: 'Historial',    icon: 'history' },
    { id: 'incidencias',  label: 'Incidencias',  icon: 'report' },
    { id: 'impacto',      label: 'Impacto',      icon: 'crisis_alert' },
    { id: 'diagnosticos', label: 'Diagnósticos', icon: 'monitor_heart' },
    { id: 'croquis',      label: 'Planta',       icon: 'map' },
  ],
  gerente: [
    { id: 'historial',    label: 'Historial',    icon: 'history' },
    { id: 'incidencias',  label: 'Incidencias',  icon: 'report' },
    { id: 'impacto',      label: 'Impacto',      icon: 'crisis_alert' },
    { id: 'lineas',       label: 'Lineas',       icon: 'schema' },
    { id: 'diagnosticos', label: 'Diagnósticos', icon: 'monitor_heart' },
    { id: 'usuarios',     label: 'Usuarios',     icon: 'group' },
    { id: 'croquis',      label: 'Planta',       icon: 'map' },
  ],
  // Superusuario uses its own hidden panel, but can also view all tabs
  superusuario: [
    { id: 'manual',       label: 'Manual',       icon: 'tune' },
    { id: 'inteligente',  label: 'Inteligente',  icon: 'psychology' },
    { id: 'historial',    label: 'Historial',    icon: 'history' },
    { id: 'incidencias',  label: 'Incidencias',  icon: 'report' },
    { id: 'impacto',      label: 'Impacto',      icon: 'crisis_alert' },
    { id: 'lineas',       label: 'Lineas',       icon: 'schema' },
    { id: 'diagnosticos', label: 'Diagnósticos', icon: 'monitor_heart' },
    { id: 'usuarios',     label: 'Usuarios',     icon: 'admin_panel_settings' },
    { id: 'auditoria',    label: 'Auditoría',    icon: 'summarize' },
    { id: 'croquis',      label: 'Planta',       icon: 'map' },
  ],
};

const DEFAULT_VIEW_BY_ROLE = {
  operativo:      'manual',
  administrativo: 'historial',
  gerente:        'historial',
  superusuario:   'manual',
};

/* ════════════════════════════════════════════════════════════════════════
   APP COMPONENT
════════════════════════════════════════════════════════════════════════ */
function App() {
  const { user } = useAuth();
  const role = user?.role;

  const navItems = NAV_ITEMS_BY_ROLE[role] || NAV_ITEMS_BY_ROLE.operativo;
  const [currentView, setCurrentView] = useState(DEFAULT_VIEW_BY_ROLE[role] || 'manual');

  const [isModalActive,    setIsModalActive]    = useState(false);
  const [isOverlayActive,  setIsOverlayActive]  = useState(false);
  const [isEvalModalActive,setIsEvalModalActive] = useState(false);

  const [activeSession,      setActiveSession]      = useState(null);
  const [pendingSessionData, setPendingSessionData] = useState(null);
  const [pendingEvalData,    setPendingEvalData]    = useState(null);
  const [baselineData,       setBaselineData]       = useState(null);
  const [historyRefreshKey,  setHistoryRefreshKey]  = useState(0);

  const [sensorData, setSensorData] = useState({ ph: '8.7', turbidez: '112 NTU', dosis: '+15%' });

  // Sync currentView to role on login/logout
  useEffect(() => {
    // eslint-disable-next-line
    setCurrentView(DEFAULT_VIEW_BY_ROLE[role] || 'manual');
  }, [role]);

  // Restore open session on start (must be before conditional return)
  useEffect(() => {
    (async () => {
      try {
        const openSessions = await getSessions('open');
        if (openSessions.length > 0) {
          const full = await getSessionById(openSessions[0].id);
          setActiveSession(full);
        }
      } catch (err) {
        console.warn('Sin sesiones abiertas:', err.message);
      }
    })();
  }, []);

  const [isReportModalActive, setIsReportModalActive] = useState(false);

  // If user is not logged in, show login
  if (!user) return <LoginView />;

  const handleViewChange = (view) => {
    setCurrentView(view);
    window.scrollTo(0, 0); // Reset scroll position when switching views
  };

  // ── Dosing Flow (Manual + Inteligente) ───────────────────────────────
  const handleAutorizar = (dosingData) => {
    if (activeSession) {
      alert('Ya hay un ciclo de tratamiento activo. Finalízalo antes de iniciar uno nuevo.');
      return;
    }
    setPendingSessionData(dosingData);
    setSensorData({
      ph:       dosingData.ph,
      turbidez: `${dosingData.tds} ppm (TDS)`,
      dosis:    `${dosingData.coagulanteAmount} mg/L de ${dosingData.coagulanteType.split(' (')[0]} / ${dosingData.floculanteAmount} ppm de ${dosingData.floculanteType.split(' (')[0]}`,
    });
    setIsModalActive(true);
  };

  const handleModalConfirm = async () => {
    setIsModalActive(false);
    setIsOverlayActive(true);
    try {
      const {
        ph, temp, tds, oxi,
        coagulanteType, coagulanteAmount,
        floculanteType, floculanteAmount,
        mode
      } = pendingSessionData;

      const sessionId = await startTreatmentSessionTransaction({
        operatorId:    1,
        prePh:         parseFloat(ph),
        preTds:        parseFloat(tds),
        preDo:         parseFloat(oxi),
        preTemp:       parseFloat(temp),
        mode:          mode || 'manual',
        coagulantName: coagulanteType,
        coagulantDose: coagulanteAmount ? parseFloat(coagulanteAmount) : 0,
        flocculantName: floculanteType,
        flocculantDose: floculanteAmount ? parseFloat(floculanteAmount) : 0,
      });

      const full = await getSessionById(sessionId);
      setActiveSession(full);
      setHistoryRefreshKey(prev => prev + 1);
    } catch (err) {
      console.error('Error starting session:', err);
      alert('Error al guardar dosificación: ' + err.message);
    }
    setTimeout(() => setIsOverlayActive(false), 1600);
  };

  const handleEvalConfirm = async (isOptimal) => {
    setIsEvalModalActive(false);
    try {
      const { ph, temp, tds, oxi } = pendingEvalData;
      await closeSession({
        sessionId: activeSession.id,
        postPh:    parseFloat(ph),
        postTemp:  parseFloat(temp),
        postTds:   parseFloat(tds),
        postDo:    parseFloat(oxi),
        isOptimal: isOptimal ? 1 : 0,
        notes:     '',
      });

      // Feed results back to MLP via API
      if (activeSession?.dosing?.length >= 2 && isOptimal) {
        const coagEvent = activeSession.dosing.find(d => d.chemical_type === 'coagulant');
        const flocEvent = activeSession.dosing.find(d => d.chemical_type === 'flocculant');
        if (coagEvent && flocEvent) {
          await registerJarraFeedback({
            ph_inicial:        parseFloat(activeSession.pre_ph),
            temp_inicial:      parseFloat(activeSession.pre_temperature),
            tds_inicial:       parseFloat(activeSession.pre_tds),
            od_inicial:        parseFloat(activeSession.pre_do),
            coagulante_usado:  parseFloat(coagEvent.dose_mgl),
            floculante_usado:  parseFloat(flocEvent.dose_mgl),
            ph_final:          parseFloat(ph),
            temp_final:        parseFloat(temp),
            tds_final:         parseFloat(tds),
            od_final:          parseFloat(oxi),
            resultado_exitoso: isOptimal,
          }).catch(e => console.warn('MLP feedback warning:', e.message));
        }
      }

      setActiveSession(null);
      setBaselineData(isOptimal ? null : { ph, temp, tds, oxi });
      setHistoryRefreshKey(prev => prev + 1);
    } catch (err) {
      console.error('Error closing session:', err);
      alert('Error al guardar resultados: ' + err.message);
    }
  };

  return (
    <>
      <Splash />
      <Header currentView={currentView} onViewChange={handleViewChange} onReportIncident={() => setIsReportModalActive(true)} navItems={navItems} />
      <TubeOverlay active={isOverlayActive} />

      <div className="app-wrapper">
        <div className="views-container">
          {/* ── OPERATIVO VIEWS ─────────────────────────── */}
          {navItems.some(n => n.id === 'manual') && (
            <main className={`view-section ${currentView === 'manual' ? 'active' : ''}`}
              style={{ display: currentView === 'manual' ? 'block' : 'none' }}>
              <MonitoreoManualView
                onAutorizar={handleAutorizar}
                activeSession={activeSession}
                onEvaluar={(postData) => { setPendingEvalData(postData); setIsEvalModalActive(true); }}
                baselineData={baselineData}
              />
            </main>
          )}

          {navItems.some(n => n.id === 'inteligente') && (
            <main className={`view-section ${currentView === 'inteligente' ? 'active' : ''}`}
              style={{ display: currentView === 'inteligente' ? 'block' : 'none' }}>
              <MonitoreoInteligenteView
                onAutorizar={handleAutorizar}
                onShowOverlay={(duration) => {
                  setIsOverlayActive(true);
                  setTimeout(() => setIsOverlayActive(false), duration);
                }}
              />
            </main>
          )}

          <main className={`view-section ${currentView === 'historial' ? 'active' : ''}`}
            style={{ display: currentView === 'historial' ? 'block' : 'none' }}>
            <HistorialView key={historyRefreshKey} />
          </main>

          {navItems.some(n => n.id === 'incidencias') && (
            <main className={`view-section ${currentView === 'incidencias' ? 'active' : ''}`}
              style={{ display: currentView === 'incidencias' ? 'block' : 'none' }}>
              <IncidenciasView />
            </main>
          )}

          {navItems.some(n => n.id === 'impacto') && (
            <main className={`view-section ${currentView === 'impacto' ? 'active' : ''}`}
              style={{ display: currentView === 'impacto' ? 'block' : 'none' }}>
              <ImpactoTurbidezView />
            </main>
          )}

          {navItems.some(n => n.id === 'lineas') && (
            <main className={`view-section ${currentView === 'lineas' ? 'active' : ''}`}
              style={{ display: currentView === 'lineas' ? 'block' : 'none' }}>
              <LineasProduccionView />
            </main>
          )}

          {navItems.some(n => n.id === 'croquis') && (
            <main className={`view-section ${currentView === 'croquis' ? 'active' : ''}`}
              style={{ display: currentView === 'croquis' ? 'block' : 'none' }}>
              <CroquisView />
            </main>
          )}

          <main className={`view-section ${currentView === 'diagnosticos' ? 'active' : ''}`}
            style={{ display: currentView === 'diagnosticos' ? 'block' : 'none' }}>
            <DiagnosticosView key={historyRefreshKey} />
          </main>

          {/* ── USUARIOS VIEW (Gerente + Superusuario) ────── */}
          {navItems.some(n => n.id === 'usuarios') && (
            <main className={`view-section ${currentView === 'usuarios' ? 'active' : ''}`}
              style={{ display: currentView === 'usuarios' ? 'block' : 'none' }}>
              <UserManagementView />
            </main>
          )}

          {/* ── AUDITORÍA VIEW (Superusuario only) ─────────── */}
          {navItems.some(n => n.id === 'auditoria') && (
            <main className={`view-section ${currentView === 'auditoria' ? 'active' : ''}`}
              style={{ display: currentView === 'auditoria' ? 'block' : 'none' }}>
              <AuditLogView />
            </main>
          )}
        </div>
      </div>

      {/* ── Dosing Confirmation Modal ────────────────────── */}
      <Modal
        active={isModalActive}
        onClose={() => setIsModalActive(false)}
        onConfirm={handleModalConfirm}
        data={sensorData}
      />

      {/* ── Evaluation Modal ─────────────────────────────── */}
      <div className={`modal-overlay ${isEvalModalActive ? 'active' : ''}`} style={{ zIndex: 9999 }}>
        <div className="modal-content" style={{ maxWidth: '400px' }}>
          <h3 className="modal-title" style={{ marginBottom: '16px', color: 'var(--primary-blue)' }}>
            Evaluar Resultados
          </h3>
          <p style={{ fontSize: '14px', color: 'var(--slate-light)', marginBottom: '24px' }}>
            ¿Los valores obtenidos después de la aplicación de la dosis son los deseados (óptimos)?
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <button className="btn-primary"
              style={{ backgroundColor: 'var(--jade-green)', color: 'var(--text-on-primary)', fontWeight: 700 }}
              onClick={() => handleEvalConfirm(true)}>
              SÍ, SON ÓPTIMOS (Finalizar)
            </button>
            <button className="btn-primary"
              style={{ backgroundColor: 'var(--red-alert, #EF4444)', color: 'var(--text-on-primary)', fontWeight: 700 }}
              onClick={() => handleEvalConfirm(false)}>
              NO, REQUIERE MÁS DOSIFICACIÓN
            </button>
            <button className="btn-primary"
              style={{ backgroundColor: 'var(--slate-light, #94A3B8)', marginTop: '4px', color: 'var(--text-on-primary)', fontWeight: 700 }}
              onClick={() => setIsEvalModalActive(false)}>
              Cancelar
            </button>
          </div>
        </div>
      </div>

      <ReportIncidentModal
        active={isReportModalActive}
        onClose={() => setIsReportModalActive(false)}
        onCreated={() => { if (currentView !== 'incidencias') setCurrentView('incidencias'); }}
      />

      <BottomNav currentView={currentView} onViewChange={handleViewChange} onReportIncident={() => setIsReportModalActive(true)} navItems={navItems} />
    </>
  );
}

export default App;
