/**
 * CLARITECH — Database Schema
 * SQLite via sql.js (WASM), persisted in IndexedDB.
 *
 * Tables:
 *   operators          — plant personnel who authorise dosing
 *   chemicals          — coagulant / flocculant catalogue (seeded)
 *   treatment_sessions — one record per treatment cycle (open → closed)
 *   dosing_events      — dosing rounds within a session
 *
 * View:
 *   ml_training_data   — flattened closed sessions for ML pipeline export
 */

export const SCHEMA_SQL = `
  PRAGMA foreign_keys = ON;

  /* ── 1. OPERATORS ─────────────────────────────── */
  CREATE TABLE IF NOT EXISTS operators (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT    NOT NULL,
    code       TEXT    UNIQUE NOT NULL,   -- e.g. "OP-01"
    shift      TEXT,                     -- "mañana" | "tarde" | "noche"
    created_at TEXT    DEFAULT (datetime('now'))
  );

  /* ── 2. CHEMICALS CATALOGUE ───────────────────── */
  CREATE TABLE IF NOT EXISTS chemicals (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    name  TEXT NOT NULL,
    type  TEXT NOT NULL CHECK(type IN ('coagulant', 'flocculant')),
    unit  TEXT NOT NULL DEFAULT 'mg/L',
    notes TEXT
  );

  /* ── 3. TREATMENT SESSIONS (open-record pattern) */
  CREATE TABLE IF NOT EXISTS treatment_sessions (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    operator_id      INTEGER NOT NULL REFERENCES operators(id),

    /* — Input params (raw water) — */
    pre_ph           REAL NOT NULL,
    pre_tds          REAL NOT NULL,
    pre_do           REAL NOT NULL,
    pre_temperature  REAL NOT NULL,

    /* — Mode: "manual" | "inteligente" — */
    mode             TEXT NOT NULL DEFAULT 'manual'
                     CHECK(mode IN ('manual', 'inteligente')),

    /* — Session lifecycle — */
    status           TEXT NOT NULL DEFAULT 'open'
                     CHECK(status IN ('open', 'closed')),

    /* — Output params (treated water) — filled on close — */
    post_ph          REAL,
    post_tds         REAL,
    post_do          REAL,
    post_temperature REAL,

    /* — ML target — */
    is_optimal       INTEGER CHECK(is_optimal IN (0, 1)),
    operator_notes   TEXT,

    /* — Timestamps — */
    opened_at        TEXT NOT NULL DEFAULT (datetime('now')),
    closed_at        TEXT
  );

  /* ── 4. DOSING EVENTS ─────────────────────────── */
  CREATE TABLE IF NOT EXISTS dosing_events (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id   INTEGER NOT NULL REFERENCES treatment_sessions(id),
    chemical_id  INTEGER NOT NULL REFERENCES chemicals(id),
    dose_mgl     REAL    NOT NULL,
    dose_order   INTEGER NOT NULL DEFAULT 1,
    applied_at   TEXT    NOT NULL DEFAULT (datetime('now')),
    notes        TEXT
  );

  /* ── INDEXES ──────────────────────────────────── */
  CREATE INDEX IF NOT EXISTS idx_sessions_status      ON treatment_sessions(status);
  CREATE INDEX IF NOT EXISTS idx_sessions_operator    ON treatment_sessions(operator_id);
  CREATE INDEX IF NOT EXISTS idx_dosing_session       ON dosing_events(session_id);
  CREATE INDEX IF NOT EXISTS idx_dosing_chemical      ON dosing_events(chemical_id);

  /* ── ML TRAINING VIEW ─────────────────────────── */
  DROP VIEW IF EXISTS ml_training_data;
  CREATE VIEW ml_training_data AS
  SELECT
    ts.id                 AS session_id,
    ts.mode,
    ts.pre_ph,
    ts.pre_tds,
    ts.pre_do,
    ts.pre_temperature,

    c_coag.name           AS coagulant_name,
    de_coag.dose_mgl      AS coagulant_dose_mgl,

    c_floc.name           AS flocculant_name,
    de_floc.dose_mgl      AS flocculant_dose_mgl,

    ts.post_ph,
    ts.post_tds,
    ts.post_do,
    ts.post_temperature,

    ts.is_optimal,
    ts.opened_at,
    ts.closed_at,
    op.name               AS operator_name,
    op.shift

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

  WHERE ts.status = 'closed';
`;

/** Seed data — only inserted once (checked by chemicals count) */
export const SEED_SQL = `
  /* Default operator */
  INSERT OR IGNORE INTO operators (name, code, shift)
  VALUES ('Anna D.', 'OP-01', 'mañana');

  /* ── Coagulants ── */
  INSERT OR IGNORE INTO chemicals (id, name, type) VALUES
    (1, 'Policloruro de Aluminio (PAC)',         'coagulant'),
    (2, 'Sulfato de Aluminio',                   'coagulant'),
    (3, 'Cloruro Férrico',                       'coagulant'),
    (4, 'Sulfato Ferroso',                       'coagulant'),
    (5, 'Sulfato Férrico',                       'coagulant');

  /* ── Flocculants ── */
  INSERT OR IGNORE INTO chemicals (id, name, type) VALUES
    (6,  'PAM Aniónico (Poliacrilamida)',         'flocculant'),
    (7,  'PAM Catiónico',                         'flocculant'),
    (8,  'PAM No Iónico',                         'flocculant'),
    (9,  'Polietilenimina (PEI)',                 'flocculant'),
    (10, 'Guar Goma',                             'flocculant'),
    (11, 'Almidón Modificado',                    'flocculant');
`;
