/**
 * CLARITECH — Database Query Functions (v2.0)
 *
 * Replaces the previous sql.js (WASM/IndexedDB) approach with REST API calls
 * to the local FastAPI backend. All persistence is now centralized in
 * claritech.db (SQLite WAL) on the Edge server.
 *
 * Usage: Same public API as before, but functions are now async
 * and require the auth token to be set in localStorage.
 */

const API_BASE = '/api';

/** Returns the auth header or empty object if not logged in. */
function authHeaders() {
  const token = localStorage.getItem('claritech_token');
  return token
    ? { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

async function apiFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...authHeaders(), ...(options.headers || {}) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
    throw new Error(err.detail || `Error en la solicitud: ${res.status}`);
  }
  return res.json();
}

/* ═══════════════════════════════════════════════════════════════════════
   OPERATORS
═══════════════════════════════════════════════════════════════════════ */

/** Returns all operators. */
export async function getOperators() {
  return apiFetch('/operators');
}

/**
 * Creates a new operator.
 * @param {{ name: string, code: string, shift?: string }} op
 */
export async function createOperator({ name, code, shift = null }) {
  const params = new URLSearchParams({ name, code });
  if (shift) params.set('shift', shift);
  return apiFetch(`/operators?${params}`);
}

/* ═══════════════════════════════════════════════════════════════════════
   CHEMICALS
═══════════════════════════════════════════════════════════════════════ */

/** Returns chemicals of a given type ('coagulant' | 'flocculant'). */
export async function getChemicalsByType(type) {
  return apiFetch(`/chemicals?type=${type}`);
}

/** Returns all chemicals (both types). */
export async function getAllChemicals() {
  return apiFetch('/chemicals');
}

/* ═══════════════════════════════════════════════════════════════════════
   TREATMENT SESSIONS
═══════════════════════════════════════════════════════════════════════ */

/** Opens a new treatment session. */
export async function openSession({ operatorId, prePh, preTds, preDo, preTemp, mode = 'manual' }) {
  const params = new URLSearchParams({
    operator_id: operatorId, pre_ph: prePh, pre_tds: preTds,
    pre_do: preDo, pre_temp: preTemp, mode
  });
  return apiFetch(`/sessions/open?${params}`, { method: 'POST' });
}

/**
 * Starts a treatment session and its initial dosing events in a single transaction.
 */
export async function startTreatmentSessionTransaction({
  operatorId, prePh, preTds, preDo, preTemp, mode = 'manual',
  coagulantName, coagulantDose, flocculantName, flocculantDose
}) {
  const params = new URLSearchParams({
    operator_id: operatorId, pre_ph: prePh, pre_tds: preTds,
    pre_do: preDo, pre_temp: preTemp, mode,
  });
  if (coagulantName)  params.set('coagulant_name', coagulantName);
  if (coagulantDose)  params.set('coagulant_dose', coagulantDose);
  if (flocculantName) params.set('flocculant_name', flocculantName);
  if (flocculantDose) params.set('flocculant_dose', flocculantDose);

  const data = await apiFetch(`/sessions/start-transaction?${params}`, { method: 'POST' });
  return data.id;
}

/** Closes a session with post-treatment readings and result. */
export async function closeSession({ sessionId, postPh, postTds, postDo, postTemp, isOptimal, notes = null }) {
  const params = new URLSearchParams({
    session_id: sessionId, post_ph: postPh, post_tds: postTds,
    post_do: postDo, post_temp: postTemp, is_optimal: isOptimal,
  });
  if (notes) params.set('notes', notes);
  return apiFetch(`/sessions/close?${params}`, { method: 'POST' });
}

/** Returns all sessions (optionally filtered by status). */
export async function getSessions(status = 'all') {
  return apiFetch(`/sessions?status=${status}`);
}

/** Returns all sessions with their latest dosing events joined. */
export async function getHistorySessions() {
  return apiFetch('/sessions/history');
}

/** Returns a single session with its dosing events joined. */
export async function getSessionById(sessionId) {
  return apiFetch(`/sessions/${sessionId}`);
}

/* ═══════════════════════════════════════════════════════════════════════
   DOSING EVENTS
═══════════════════════════════════════════════════════════════════════ */

/** Records a dosing event within a session. */
export async function addDosingEvent({ sessionId, chemicalId, doseMgl, notes = null }) {
  const params = new URLSearchParams({ chemical_id: chemicalId, dose_mgl: doseMgl });
  if (notes) params.set('notes', notes);
  return apiFetch(`/sessions/${sessionId}/dosing?${params}`, { method: 'POST' });
}

/* ═══════════════════════════════════════════════════════════════════════
   ML EXPORT
═══════════════════════════════════════════════════════════════════════ */

/** Returns all closed sessions flattened for ML training. */
export async function getMLTrainingData() {
  return apiFetch('/ml/training-data');
}

/** Returns summary stats for the dashboard / diagnostics view. */
export async function getStats() {
  return apiFetch('/sessions/stats');
}

/* ═══════════════════════════════════════════════════════════════════════
   ML PIPELINE INTEGRATION
═══════════════════════════════════════════════════════════════════════ */

/**
 * Calls the Python ML pipeline to get AI dosing recommendations.
 * @param {{ ph: number, temp: number, tds: number, od: number }} params
 * @returns {{ tree: object, mlp: object, potabilidad: object, anomalia: object }}
 */
export async function getPipelinePrediction({ ph, temp, tds, od }) {
  return apiFetch('/predict', {
    method: 'POST',
    body: JSON.stringify({ ph, temp, tds, od }),
  });
}

/**
 * Registers a jarra test result for online MLP training.
 */
export async function registerJarraFeedback(jarraData) {
  return apiFetch('/ml/feedback', {
    method: 'POST',
    body: JSON.stringify(jarraData),
  });
}

/**
 * Fetches ML training data and formats it as CSV content.
 * @returns {Promise<string>}
 */
/* ═══════════════════════════════════════════════════════════════════════
   TICKETS / INCIDENCIAS (Phase 2)
═══════════════════════════════════════════════════════════════════════ */

/** Returns tickets with optional filters. */
export async function getTickets({ limit = 100, offset = 0, status, operator, sampling_point, desde, hasta } = {}) {
  const params = new URLSearchParams({ limit, offset });
  if (status) params.set('status', status);
  if (operator) params.set('operator', operator);
  if (sampling_point) params.set('sampling_point', sampling_point);
  if (desde) params.set('desde', desde);
  if (hasta) params.set('hasta', hasta);
  return apiFetch(`/tickets?${params}`);
}

/** Returns a single ticket with its observations. */
export async function getTicketById(ticketId) {
  return apiFetch(`/tickets/${ticketId}`);
}

/** Creates a manual incident report. */
export async function createTicket({ action_taken, observations, sampling_point, production_line }) {
  return apiFetch('/tickets', {
    method: 'POST',
    body: JSON.stringify({ action_taken, observations, sampling_point, production_line }),
  });
}

/** Adds an observation to a ticket. */
export async function addTicketObservation(ticketId, note) {
  return apiFetch(`/tickets/${ticketId}/observations`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });
}

/** Updates ticket status. */
export async function updateTicketStatus(ticketId, status) {
  return apiFetch(`/tickets/${ticketId}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });
}

/** Deletes a ticket and its observations (gerente/superusuario only). */
export async function deleteTicket(ticketId) {
  return apiFetch(`/tickets/${ticketId}`, { method: 'DELETE' });
}

/* ═══════════════════════════════════════════════════════════════════════
   AUDIT LOGS (Phase 2)
═══════════════════════════════════════════════════════════════════════ */

/* Phase 3: administrative intelligence */
export async function getProductionLines() {
  return apiFetch('/production-lines');
}

export async function createProductionLine(line) {
  return apiFetch('/production-lines', { method: 'POST', body: JSON.stringify(line) });
}

export async function updateProductionLine(lineId, line) {
  return apiFetch(`/production-lines/${lineId}`, { method: 'PUT', body: JSON.stringify(line) });
}

export async function deleteProductionLine(lineId) {
  return apiFetch(`/production-lines/${lineId}`, { method: 'DELETE' });
}

export async function getSensors() {
  return apiFetch('/sensors');
}

export async function createSensor(sensor) {
  return apiFetch('/sensors', { method: 'POST', body: JSON.stringify(sensor) });
}

export async function updateSensor(sensorId, sensor) {
  return apiFetch(`/sensors/${sensorId}`, { method: 'PUT', body: JSON.stringify(sensor) });
}

export async function registerSensorMaintenance(sensorId, maintenance) {
  return apiFetch(`/sensors/${sensorId}/maintenance`, {
    method: 'POST',
    body: JSON.stringify(maintenance),
  });
}

export async function getActiveTurbidityImpact() {
  return apiFetch('/turbidity-impact/active');
}

export async function evaluateTurbidityImpact(payload) {
  return apiFetch('/turbidity-impact/evaluate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function reviewTurbidityImpact(impactId, observation) {
  return apiFetch(`/turbidity-impact/${impactId}/review`, {
    method: 'POST',
    body: JSON.stringify({ observation }),
  });
}

/* ═══════════════════════════════════════════════════════════════════════
   CROQUIS / PLANO (Fase 5)
═══════════════════════════════════════════════════════════════════════ */

export async function getCroquis() {
  return apiFetch('/croquis');
}

export async function saveCroquis(data) {
  return apiFetch('/croquis', { method: 'PUT', body: JSON.stringify(data) });
}

export async function getPuntosMuestreo() {
  return apiFetch('/puntos-muestreo');
}

export async function getPuntoMuestreo(id) {
  return apiFetch(`/puntos-muestreo/${id}`);
}

/** Returns audit log entries with optional filters (superusuario only). */
export async function getAuditLogs({ limit = 100, offset = 0, usuario, accion, resultado, desde, hasta } = {}) {
  const params = new URLSearchParams({ limit, offset });
  if (usuario) params.set('usuario', usuario);
  if (accion) params.set('accion', accion);
  if (resultado) params.set('resultado', resultado);
  if (desde) params.set('desde', desde);
  if (hasta) params.set('hasta', hasta);
  return apiFetch(`/audit-logs?${params}`);
}

/** Returns the count of audit log entries matching filters. */
export async function countAuditLogs({ usuario, accion, resultado, desde, hasta } = {}) {
  const params = new URLSearchParams();
  if (usuario) params.set('usuario', usuario);
  if (accion) params.set('accion', accion);
  if (resultado) params.set('resultado', resultado);
  if (desde) params.set('desde', desde);
  if (hasta) params.set('hasta', hasta);
  const data = await apiFetch(`/audit-logs/count?${params}`);
  return data.total;
}

export async function exportMLDataAsCSV() {
  const data = await getMLTrainingData();
  if (!data || data.length === 0) return '';
  
  // Define columns
  const headers = [
    'session_id', 'mode', 'pre_ph', 'pre_tds', 'pre_do', 'pre_temperature',
    'coagulant_name', 'coagulant_dose_mgl', 'floculant_name', 'floculant_dose_mgl',
    'post_ph', 'post_tds', 'post_do', 'post_temperature', 'is_optimal',
    'opened_at', 'closed_at', 'operator_name', 'shift'
  ];
  
  const csvRows = [headers.join(',')];
  
  for (const row of data) {
    const values = headers.map(header => {
      const val = row[header];
      if (val === null || val === undefined) return '';
      // Escape commas and quotes if it's a string
      const stringVal = String(val);
      if (stringVal.includes(',') || stringVal.includes('"') || stringVal.includes('\n')) {
        return `"${stringVal.replace(/"/g, '""')}"`;
      }
      return stringVal;
    });
    csvRows.push(values.join(','));
  }
  
  return csvRows.join('\n');
}
