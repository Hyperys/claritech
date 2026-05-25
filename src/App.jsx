import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { Splash } from './components/Splash';
import { TubeOverlay } from './components/TubeOverlay';
import { Modal } from './components/Modal';
import { BottomNav } from './components/BottomNav';

import { MonitoreoManualView } from './views/MonitoreoManual';
import { MonitoreoInteligenteView } from './views/MonitoreoInteligente';
import { HistorialView } from './views/Historial';
import { DiagnosticosView } from './views/Diagnosticos';

import {
  closeSession,
  getSessions,
  getSessionById,
  startTreatmentSessionTransaction
} from './db';
import { feedbackToMLP } from './ai/mlpModel';

function App() {
  const [currentView, setCurrentView] = useState('manual');
  const [isModalActive, setIsModalActive] = useState(false);
  const [isOverlayActive, setIsOverlayActive] = useState(false);
  
  // DB states
  const [activeSession, setActiveSession] = useState(null);
  const [pendingSessionData, setPendingSessionData] = useState(null);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  const [isEvalModalActive, setIsEvalModalActive] = useState(false);
  const [pendingEvalData, setPendingEvalData] = useState(null);
  const [baselineData, setBaselineData] = useState(null);

  const [sensorData, setSensorData] = useState({
    ph: '8.7',
    turbidez: '112 NTU',
    dosis: '+15%'
  });

  // Restore open session on start
  useEffect(() => {
    try {
      const openSessions = getSessions('open');
      if (openSessions.length > 0) {
        const fullSession = getSessionById(openSessions[0].id);
        setActiveSession(fullSession);
      }
    } catch (err) {
      console.error('Error restoring active session:', err);
    }
  }, []);

  const handleViewChange = (view) => {
    setCurrentView(view);
  };

  const handleAutorizar = (dosingData) => {
    if (activeSession) {
      alert('Ya hay un ciclo de tratamiento activo. Finalízalo antes de iniciar uno nuevo.');
      return;
    }
    setPendingSessionData(dosingData);
    setSensorData({
      ph: dosingData.ph,
      turbidez: `${dosingData.tds} ppm (TDS)`,
      dosis: `${dosingData.coagulanteAmount} mg/L de ${dosingData.coagulanteType.split(' (')[0]} / ${dosingData.floculanteAmount} ppm de ${dosingData.floculanteType.split(' (')[0]}`
    });
    setIsModalActive(true);
  };

  const handleModalClose = () => {
    setIsModalActive(false);
  };

  const handleModalConfirm = () => {
    setIsModalActive(false);
    setIsOverlayActive(true);
    
    try {
      const { ph, temp, tds, oxi, coagulanteType, coagulanteAmount, floculanteType, floculanteAmount, mode } = pendingSessionData;
      
      const sessionId = startTreatmentSessionTransaction({
        operatorId: 1, // Default operator: Anna D.
        prePh: parseFloat(ph),
        preTds: parseFloat(tds),
        preDo: parseFloat(oxi),
        preTemp: parseFloat(temp),
        mode: mode || 'manual',
        coagulantName: coagulanteType,
        coagulantDose: coagulanteAmount ? parseFloat(coagulanteAmount) : 0,
        flocculantName: floculanteType,
        flocculantDose: floculanteAmount ? parseFloat(floculanteAmount) : 0
      });

      // Load full session details and set active
      const fullSession = getSessionById(sessionId);
      setActiveSession(fullSession);
      
      // Trigger a refresh on history/diagnostics
      setHistoryRefreshKey(prev => prev + 1);

    } catch (err) {
      console.error('Error starting session in database:', err);
      alert('Error al guardar dosificación en base de datos: ' + err.message);
    }
    
    // Simulate ID3 + KNN processing animation
    setTimeout(() => {
      setIsOverlayActive(false);
    }, 1600);
  };

  const handleEvaluar = (postData) => {
    setPendingEvalData(postData);
    setIsEvalModalActive(true);
  };

  const handleEvalConfirm = (isOptimal) => {
    setIsEvalModalActive(false);
    
    try {
      const { ph, temp, tds, oxi } = pendingEvalData;
      
      closeSession({
        sessionId: activeSession.id,
        postPh: parseFloat(ph),
        postTemp: parseFloat(temp),
        postTds: parseFloat(tds),
        postDo: parseFloat(oxi),
        isOptimal: isOptimal ? 1 : 0,
        notes: ''
      });

      // Feed real results to MLP so it can learn from this cycle
      if (activeSession?.dosing?.length >= 2) {
        const coagEvent = activeSession.dosing.find(d => d.chemical_type === 'coagulant');
        const flocEvent = activeSession.dosing.find(d => d.chemical_type === 'flocculant');
        if (coagEvent && flocEvent) {
          feedbackToMLP({
            ph:            parseFloat(activeSession.pre_ph),
            temp:          parseFloat(activeSession.pre_temperature),
            tds:           parseFloat(activeSession.pre_tds),
            od:            parseFloat(activeSession.pre_do),
            gtCoag:        parseFloat(coagEvent.dose_mgl),
            gtFloc:        parseFloat(flocEvent.dose_mgl),
            predArbolCoag: parseFloat(coagEvent.dose_mgl), // best proxy
            predArbolFloc: parseFloat(flocEvent.dose_mgl),
            isOptimal,
          });
        }
      }

      setActiveSession(null);
      if (isOptimal) {
        setBaselineData(null);
      } else {
        setBaselineData({ ph, temp, tds, oxi });
      }

      setHistoryRefreshKey(prev => prev + 1);

    } catch (err) {
      console.error('Error closing session:', err);
      alert('Error al guardar resultados en la base de datos: ' + err.message);
    }
  };

  return (
    <>
      <Splash />
      <Header currentView={currentView} onViewChange={handleViewChange} />
      <TubeOverlay active={isOverlayActive} />

      <div className="app-wrapper">
        <div className="views-container">
          
          <main className={`view-section ${currentView === 'manual' ? 'active' : ''}`} style={{ display: currentView === 'manual' ? 'block' : 'none' }}>
            <MonitoreoManualView 
              onAutorizar={handleAutorizar} 
              activeSession={activeSession} 
              onEvaluar={handleEvaluar}
              baselineData={baselineData}
            />
          </main>
          <main className={`view-section ${currentView === 'inteligente' ? 'active' : ''}`} style={{ display: currentView === 'inteligente' ? 'block' : 'none' }}>
            <MonitoreoInteligenteView 
              onAutorizar={handleAutorizar} 
              onShowOverlay={(duration) => {
                setIsOverlayActive(true);
                setTimeout(() => setIsOverlayActive(false), duration);
              }}
            />
          </main>
          <main className={`view-section ${currentView === 'historial' ? 'active' : ''}`} style={{ display: currentView === 'historial' ? 'block' : 'none' }}>
            <HistorialView key={historyRefreshKey} />
          </main>
          <main className={`view-section ${currentView === 'diagnosticos' ? 'active' : ''}`} style={{ display: currentView === 'diagnosticos' ? 'block' : 'none' }}>
            <DiagnosticosView key={historyRefreshKey} />
          </main>
        </div>
      </div>

      <Modal 
        active={isModalActive} 
        onClose={handleModalClose} 
        onConfirm={handleModalConfirm}
        data={sensorData}
      />

      <div className={`modal-overlay ${isEvalModalActive ? 'active' : ''}`} style={{ zIndex: 9999 }}>
        <div className="modal-content" style={{ maxWidth: '400px' }}>
          <h3 className="modal-title" style={{ marginBottom: '16px', color: 'var(--primary-blue)' }}>Evaluar Resultados</h3>
          <p style={{ fontSize: '14px', color: 'var(--slate-light)', marginBottom: '24px' }}>
            ¿Los valores obtenidos después de la aplicación de la dosis son los deseados (óptimos)?
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <button 
              className="btn-primary" 
              style={{ backgroundColor: 'var(--jade-green)' }}
              onClick={() => handleEvalConfirm(true)}
            >
              SÍ, SON ÓPTIMOS (Finalizar)
            </button>
            <button 
              className="btn-primary" 
              style={{ backgroundColor: 'var(--red-alert, #EF4444)' }}
              onClick={() => handleEvalConfirm(false)}
            >
              NO, REQUIERE MÁS DOSIFICACIÓN
            </button>
            <button 
              className="btn-primary" 
              style={{ backgroundColor: 'var(--slate-light, #94A3B8)', marginTop: '4px' }}
              onClick={() => setIsEvalModalActive(false)}
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>

      <BottomNav currentView={currentView} onViewChange={handleViewChange} />
    </>
  );
}

export default App;
