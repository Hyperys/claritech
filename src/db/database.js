/**
 * CLARITECH — Database Engine
 *
 * Initialises sql.js (SQLite WASM), runs schema migrations, seeds data,
 * and persists the binary DB to IndexedDB so data survives page refreshes.
 *
 * Usage:
 *   import { initDB } from './database';
 *   const db = await initDB();
 */

import initSqlJs from 'sql.js';
import { SCHEMA_SQL, SEED_SQL } from './schema';

const IDB_NAME    = 'claritech_db';
const IDB_STORE   = 'sqliteStore';
const IDB_KEY     = 'claritech.sqlite';
const WASM_PATH   = '/sql-wasm.wasm';

/* ─── IndexedDB helpers ──────────────────────────────────────────────── */

function openIDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = (e) => {
      e.target.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(e.target.error);
  });
}

async function loadFromIDB() {
  const idb   = await openIDB();
  return new Promise((resolve, reject) => {
    const tx    = idb.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req   = store.get(IDB_KEY);
    req.onsuccess = (e) => resolve(e.target.result ?? null);
    req.onerror   = (e) => reject(e.target.error);
  });
}

async function saveToIDB(uint8Array) {
  const idb   = await openIDB();
  return new Promise((resolve, reject) => {
    const tx    = idb.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req   = store.put(uint8Array, IDB_KEY);
    req.onsuccess = () => resolve();
    req.onerror   = (e) => reject(e.target.error);
  });
}

/* ─── DB initialisation ──────────────────────────────────────────────── */

let _db   = null;
let _SQL  = null;

/**
 * Call once at app start. Returns the sql.js Database instance.
 * Subsequent calls return the cached instance.
 */
export async function initDB() {
  if (_db) return _db;

  // Load sql.js WASM
  _SQL = await initSqlJs({ locateFile: () => WASM_PATH });

  // Try to restore from IndexedDB
  const saved = await loadFromIDB();

  if (saved) {
    _db = new _SQL.Database(saved);
  } else {
    _db = new _SQL.Database();
  }

  // Always (re-)run schema — CREATE IF NOT EXISTS + DROP/CREATE VIEW is safe
  _db.run(SCHEMA_SQL);

  // Seed only if chemicals table is empty
  const [{ values }] = _db.exec(`SELECT COUNT(*) FROM chemicals`);
  if (values[0][0] === 0) {
    _db.run(SEED_SQL);
  }

  // Persist immediately after init
  await persist();

  return _db;
}

/**
 * Persist the current DB state to IndexedDB.
 * Call after any write operation.
 */
export async function persist() {
  if (!_db) return;
  await saveToIDB(_db.export());
}

/** Get the active DB instance (must have called initDB first). */
export function getDB() {
  if (!_db) throw new Error('DB not initialised — call initDB() first.');
  return _db;
}
