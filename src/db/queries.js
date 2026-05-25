/**
 * CLARITECH — Database Query Functions
 *
 * All reads and writes go through this module.
 * Each write calls persist() automatically.
 *
 * Naming convention:
 *   get*   — SELECT, returns JS objects
 *   create*— INSERT, returns new row id
 *   update*— UPDATE
 *   close* — closes an open session
 */

import { getDB, persist } from './database';

/* ─── Helper: rows → array of plain objects ─────────────────────────── */
function rowsToObjects(result) {
  if (!result || result.length === 0) return [];
  const { columns, values } = result[0];
  return values.map((row) =>
    Object.fromEntries(columns.map((col, i) => [col, row[i]]))
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   OPERATORS
═══════════════════════════════════════════════════════════════════════ */

/** Returns all operators. */
export function getOperators() {
  const db = getDB();
  const res = db.exec(`SELECT * FROM operators ORDER BY name`);
  return rowsToObjects(res);
}

/**
 * Creates a new operator.
 * @param {{ name: string, code: string, shift?: string }} op
 * @returns {number} new operator id
 */
export function createOperator({ name, code, shift = null }) {
  const db = getDB();
  db.run(
    `INSERT INTO operators (name, code, shift) VALUES (?, ?, ?)`,
    [name, code, shift]
  );
  persist();
  return db.exec(`SELECT last_insert_rowid() AS id`)[0].values[0][0];
}

/* ═══════════════════════════════════════════════════════════════════════
   CHEMICALS
═══════════════════════════════════════════════════════════════════════ */

/** Returns all chemicals of a given type ('coagulant' | 'flocculant'). */
export function getChemicalsByType(type) {
  const db = getDB();
  const res = db.exec(
    `SELECT * FROM chemicals WHERE type = ? ORDER BY name`,
    [type]
  );
  return rowsToObjects(res);
}

/** Returns all chemicals (both types). */
export function getAllChemicals() {
  const db = getDB();
  const res = db.exec(`SELECT * FROM chemicals ORDER BY type, name`);
  return rowsToObjects(res);
}

/**
 * Finds a chemical id by its name (case-insensitive match).
 * Returns the id or null if not found.
 * @param {string} name
 */
export function getChemicalIdByName(name) {
  const db = getDB();
  const res = db.exec(
    `SELECT id FROM chemicals WHERE LOWER(name) = LOWER(?) LIMIT 1`,
    [name]
  );
  if (!res.length || !res[0].values.length) return null;
  return res[0].values[0][0];
}

/* ═══════════════════════════════════════════════════════════════════════
   TREATMENT SESSIONS
═══════════════════════════════════════════════════════════════════════ */

/**
 * Opens a new treatment session (status = 'open').
 * Call this when the operator fills in the initial water parameters.
 *
 * @param {{
 *   operatorId   : number,
 *   prePh        : number,
 *   preTds       : number,
 *   preDo        : number,
 *   preTemp      : number,
 *   mode         : 'manual' | 'inteligente'
 * }} params
 * @returns {number} new session id
 */
export function openSession({ operatorId, prePh, preTds, preDo, preTemp, mode = 'manual' }) {
  const db = getDB();
  db.run(
    `INSERT INTO treatment_sessions
       (operator_id, pre_ph, pre_tds, pre_do, pre_temperature, mode)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [operatorId, prePh, preTds, preDo, preTemp, mode]
  );
  persist();
}

/**
 * Starts a treatment session and its initial dosing events in a single transaction.
 *
 * @param {{
 *   operatorId       : number,
 *   prePh            : number,
 *   preTds           : number,
 *   preDo            : number,
 *   preTemp          : number,
 *   mode             : 'manual' | 'inteligente',
 *   coagulantName?   : string,
 *   coagulantDose?   : number,
 *   flocculantName?  : string,
 *   flocculantDose?  : number
 * }} params
 * @returns {number} new session id
 */
export function startTreatmentSessionTransaction({
  operatorId, prePh, preTds, preDo, preTemp, mode = 'manual',
  coagulantName, coagulantDose, flocculantName, flocculantDose
}) {
  const db = getDB();
  try {
    db.run('BEGIN TRANSACTION');

    // 1. Open Session
    db.run(
      `INSERT INTO treatment_sessions
         (operator_id, pre_ph, pre_tds, pre_do, pre_temperature, mode)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [operatorId, prePh, preTds, preDo, preTemp, mode]
    );
    const sessionId = db.exec(`SELECT last_insert_rowid() AS id`)[0].values[0][0];

    // 2. Add Coagulant
    if (coagulantName && coagulantDose > 0) {
      const cRes = db.exec(
        `SELECT id FROM chemicals WHERE LOWER(name) = LOWER(?) LIMIT 1`,
        [coagulantName]
      );
      const coagId = cRes.length && cRes[0].values.length ? cRes[0].values[0][0] : 1;
      
      db.run(
        `INSERT INTO dosing_events (session_id, chemical_id, dose_mgl, dose_order)
         VALUES (?, ?, ?, 1)`,
        [sessionId, coagId, coagulantDose]
      );
    }

    // 3. Add Flocculant
    if (flocculantName && flocculantDose > 0) {
      const fRes = db.exec(
        `SELECT id FROM chemicals WHERE LOWER(name) = LOWER(?) LIMIT 1`,
        [flocculantName]
      );
      const flocId = fRes.length && fRes[0].values.length ? fRes[0].values[0][0] : 6;

      db.run(
        `INSERT INTO dosing_events (session_id, chemical_id, dose_mgl, dose_order)
         VALUES (?, ?, ?, 2)`,
        [sessionId, flocId, flocculantDose]
      );
    }

    db.run('COMMIT');
    persist();
    return sessionId;
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

/**
 * Closes a session with post-treatment readings and result.
 *
 * @param {{
 *   sessionId    : number,
 *   postPh       : number,
 *   postTds      : number,
 *   postDo       : number,
 *   postTemp     : number,
 *   isOptimal    : 0 | 1,
 *   notes?       : string
 * }} params
 */
export function closeSession({ sessionId, postPh, postTds, postDo, postTemp, isOptimal, notes = null }) {
  const db = getDB();
  db.run(
    `UPDATE treatment_sessions SET
       post_ph = ?, post_tds = ?, post_do = ?, post_temperature = ?,
       is_optimal = ?, operator_notes = ?,
       status = 'closed', closed_at = datetime('now')
     WHERE id = ?`,
    [postPh, postTds, postDo, postTemp, isOptimal, notes, sessionId]
  );
  persist();
}

/**
 * Returns all sessions (optionally filtered by status).
 * @param {'open'|'closed'|'all'} status
 */
export function getSessions(status = 'all') {
  const db = getDB();
  const sql =
    status === 'all'
      ? `SELECT ts.*, op.name AS operator_name, op.shift
           FROM treatment_sessions ts
           JOIN operators op ON op.id = ts.operator_id
          ORDER BY ts.opened_at DESC`
      : `SELECT ts.*, op.name AS operator_name, op.shift
           FROM treatment_sessions ts
           JOIN operators op ON op.id = ts.operator_id
          WHERE ts.status = ?
          ORDER BY ts.opened_at DESC`;

  const res = status === 'all' ? db.exec(sql) : db.exec(sql, [status]);
  return rowsToObjects(res);
}

/**
 * Returns all sessions (both open and closed) with their corresponding latest dosing events.
 */
export function getHistorySessions() {
  const db = getDB();
  const res = db.exec(`
    SELECT
      ts.id,
      ts.mode,
      ts.status,
      ts.pre_ph,
      ts.pre_tds,
      ts.pre_do,
      ts.pre_temperature,
      ts.post_ph,
      ts.post_tds,
      ts.post_do,
      ts.post_temperature,
      ts.is_optimal,
      ts.opened_at,
      ts.closed_at,
      op.name AS operator_name,
      c_coag.name AS coagulant_name,
      de_coag.dose_mgl AS coagulant_dose_mgl,
      c_floc.name AS flocculant_name,
      de_floc.dose_mgl AS flocculant_dose_mgl
    FROM treatment_sessions ts
    JOIN operators op ON op.id = ts.operator_id
    LEFT JOIN dosing_events de_coag ON de_coag.session_id = ts.id
      AND de_coag.dose_order = (
        SELECT MAX(d2.dose_order) FROM dosing_events d2
        JOIN chemicals c2 ON c2.id = d2.chemical_id
        WHERE d2.session_id = ts.id AND c2.type = 'coagulant'
      )
    LEFT JOIN chemicals c_coag ON c_coag.id = de_coag.chemical_id
    LEFT JOIN dosing_events de_floc ON de_floc.session_id = ts.id
      AND de_floc.dose_order = (
        SELECT MAX(d3.dose_order) FROM dosing_events d3
        JOIN chemicals c3 ON c3.id = d3.chemical_id
        WHERE d3.session_id = ts.id AND c3.type = 'flocculant'
      )
    LEFT JOIN chemicals c_floc ON c_floc.id = de_floc.chemical_id
    ORDER BY ts.opened_at DESC
  `);
  return rowsToObjects(res);
}

/**
 * Returns a single session with its dosing events (joined).
 * @param {number} sessionId
 */
export function getSessionById(sessionId) {
  const db = getDB();
  const sessionRes = db.exec(
    `SELECT ts.*, op.name AS operator_name, op.shift
       FROM treatment_sessions ts
       JOIN operators op ON op.id = ts.operator_id
      WHERE ts.id = ?`,
    [sessionId]
  );
  const session = rowsToObjects(sessionRes)[0] ?? null;
  if (!session) return null;

  const dosingRes = db.exec(
    `SELECT de.*, c.name AS chemical_name, c.type AS chemical_type, c.unit
       FROM dosing_events de
       JOIN chemicals c ON c.id = de.chemical_id
      WHERE de.session_id = ?
      ORDER BY de.dose_order, de.applied_at`,
    [sessionId]
  );
  session.dosing = rowsToObjects(dosingRes);
  return session;
}

/* ═══════════════════════════════════════════════════════════════════════
   DOSING EVENTS
═══════════════════════════════════════════════════════════════════════ */

/**
 * Records a dosing event within a session.
 * dose_order increments automatically based on existing rounds.
 *
 * @param {{
 *   sessionId  : number,
 *   chemicalId : number,
 *   doseMgl    : number,
 *   notes?     : string
 * }} params
 * @returns {number} new dosing_event id
 */
export function addDosingEvent({ sessionId, chemicalId, doseMgl, notes = null }) {
  const db = getDB();

  // Determine next dose_order for this session
  const orderRes = db.exec(
    `SELECT COALESCE(MAX(dose_order), 0) + 1 AS next_order
       FROM dosing_events WHERE session_id = ?`,
    [sessionId]
  );
  const nextOrder = orderRes[0].values[0][0];

  db.run(
    `INSERT INTO dosing_events (session_id, chemical_id, dose_mgl, dose_order, notes)
     VALUES (?, ?, ?, ?, ?)`,
    [sessionId, chemicalId, doseMgl, nextOrder, notes]
  );
  persist();
  return db.exec(`SELECT last_insert_rowid() AS id`)[0].values[0][0];
}

/* ═══════════════════════════════════════════════════════════════════════
   ML EXPORT
═══════════════════════════════════════════════════════════════════════ */

/**
 * Returns all closed sessions flattened for ML training.
 * Includes is_optimal flag for sample weighting.
 */
export function getMLTrainingData() {
  const db = getDB();
  const res = db.exec(`SELECT * FROM ml_training_data ORDER BY closed_at`);
  return rowsToObjects(res);
}

/**
 * Exports ML training data as a CSV string.
 */
export function exportMLDataAsCSV() {
  const data = getMLTrainingData();
  if (data.length === 0) return '';
  const headers = Object.keys(data[0]).join(',');
  const rows = data.map((row) =>
    Object.values(row)
      .map((v) => (v === null ? '' : String(v).includes(',') ? `"${v}"` : v))
      .join(',')
  );
  return [headers, ...rows].join('\n');
}

/**
 * Returns summary stats for the dashboard / diagnostics view.
 */
export function getStats() {
  const db = getDB();
  const res = db.exec(`
    SELECT
      (SELECT COUNT(*) FROM treatment_sessions)                              AS total_sessions,
      (SELECT COUNT(*) FROM treatment_sessions WHERE status = 'open')        AS open_sessions,
      (SELECT COUNT(*) FROM treatment_sessions WHERE is_optimal = 1)         AS optimal_sessions,
      (SELECT COUNT(*) FROM treatment_sessions WHERE is_optimal = 0)         AS non_optimal_sessions,
      (SELECT COUNT(*) FROM dosing_events)                                   AS total_dosing_events,
      (SELECT ROUND(AVG(pre_ph), 2) FROM treatment_sessions)                 AS avg_pre_ph,
      (SELECT ROUND(AVG(pre_temperature), 2) FROM treatment_sessions)        AS avg_pre_temp
  `);
  return rowsToObjects(res)[0] ?? {};
}
