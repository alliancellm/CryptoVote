/**
 * src/database/db.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SQLite3 (async/callback) veritabanı katmanı.
 *
 * sqlite3 paketi callback tabanlı çalışır; burada Promise sarmalayıcılarla
 * async/await uyumlu hale getirilmiştir.
 *
 * Şema:
 *   voters : id | voter_hash (SHA-256 TC özeti, UNQ) | has_voted | registered_at
 *   votes  : id | encrypted_vote (RSA-4096 base64)   | timestamp | prev_hash | current_hash
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

const sqlite3 = require('sqlite3').verbose();
const path    = require('path');
const fs      = require('fs');

const DB_DIR  = path.resolve(__dirname, '..', '..', 'data');
const DB_PATH = path.join(DB_DIR, 'cryptovote.db');

// data/ klasörünü oluştur
if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });

// ── Singleton bağlantı ────────────────────────────────────────────────────────
let _db = null;

/**
 * Singleton sqlite3.Database nesnesini döner.
 * İlk çağrıda veritabanını açar ve şemayı oluşturur.
 * @returns {sqlite3.Database}
 */
const getDb = () => {
  if (_db) return _db;

  _db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) {
      console.error('❌  Veritabanı açılamadı:', err.message);
      process.exit(1);
    }
    console.log(`✅  Veritabanı açıldı: ${DB_PATH}`);
  });

  // Seri mod: aynı bağlantıdaki sorgular sırayla çalışır
  _db.serialize(() => {
    _db.run('PRAGMA journal_mode = WAL');
    _db.run('PRAGMA busy_timeout = 5000');
    _db.run('PRAGMA foreign_keys = ON');
    _db.exec(`
      CREATE TABLE IF NOT EXISTS voters (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        voter_hash    TEXT    NOT NULL UNIQUE,
        has_voted     INTEGER NOT NULL DEFAULT 0,
        registered_at TEXT    NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS votes (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        encrypted_vote TEXT    NOT NULL,
        timestamp      TEXT    NOT NULL,
        prev_hash      TEXT    NOT NULL,
        current_hash   TEXT    NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_voters_hash ON voters(voter_hash);
    `, (err) => {
      if (err) console.error('❌  Şema oluşturulamadı:', err.message);
      else     console.log('✅  Şema hazır.');
    });
  });

  return _db;
};

// ── Promise sarmalayıcılar ────────────────────────────────────────────────────

/**
 * db.run() — INSERT / UPDATE / DELETE / PRAGMA için
 * @returns {Promise<{lastID: number, changes: number}>}
 */
const dbRun = (sql, params = []) =>
  new Promise((resolve, reject) => {
    getDb().run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });

/**
 * db.get() — Tek satır SELECT için
 * @returns {Promise<object|undefined>}
 */
const dbGet = (sql, params = []) =>
  new Promise((resolve, reject) => {
    getDb().get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });

/**
 * db.all() — Çok satır SELECT için
 * @returns {Promise<object[]>}
 */
const dbAll = (sql, params = []) =>
  new Promise((resolve, reject) => {
    getDb().all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });

// ── Transaksiyon kuyruğu (tek bağlantıda eşzamanlı istekleri sıralar) ─────────
let _txQueue = Promise.resolve();

/**
 * Verilen async fonksiyonu tek bir SQLite IMMEDIATE transaksiyonunda
 * seri olarak çalıştırır. Eşzamanlı isteklerin birbirinin transaksiyonunu
 * bozmasını engeller.
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
const withTransaction = (fn) => {
  const run = async () => {
    await dbRun('BEGIN IMMEDIATE');
    try {
      const result = await fn();
      await dbRun('COMMIT');
      return result;
    } catch (err) {
      try { await dbRun('ROLLBACK'); } catch (_) { /* görmezden gel */ }
      throw err;
    }
  };
  const next = _txQueue.then(run, run);
  _txQueue = next.catch(() => {});
  return next;
};

/**
 * Veritabanı bağlantısını temiz şekilde kapatır (CLI script ve testler için).
 * @returns {Promise<void>}
 */
const closeDb = () =>
  new Promise((resolve, reject) => {
    if (!_db) return resolve();
    const instance = _db;
    _db = null;
    instance.close((err) => (err ? reject(err) : resolve()));
  });

// ── Yardımcı sorgular ─────────────────────────────────────────────────────────

/**
 * Son bloğun hash'ini döner. Hiç oy yoksa "GENESIS" döner.
 * @returns {Promise<string>}
 */
const getLastBlockHash = async () => {
  const row = await dbGet(
    'SELECT current_hash FROM votes ORDER BY id DESC LIMIT 1'
  );
  return row ? row.current_hash : 'GENESIS';
};

/**
 * Tüm blokları ekleme sırasıyla döner (zincir doğrulama + sayım için).
 * @returns {Promise<object[]>}
 */
const getAllBlocks = () =>
  dbAll('SELECT * FROM votes ORDER BY id ASC');

module.exports = {
  getDb, dbRun, dbGet, dbAll,
  withTransaction, closeDb,
  getLastBlockHash, getAllBlocks,
};
