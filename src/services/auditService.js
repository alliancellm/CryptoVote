/**
 * src/services/auditService.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Hafta 13 — DÖÇ 3: AES-256-GCM Denetim Logu
 *
 * Her kayıt ayrı ayrı AES-256-GCM ile şifrelenir.
 * Format: satır başına bir JSON nesnesi (NDJSON).
 *
 * Örnek şifreli satır:
 *   {"iv":"…","authTag":"…","ciphertext":"…"}
 *
 * Düz metin içeriği (şifre çözüldükten sonra):
 *   { blockId, anonymousToken, currentHash, timestamp }
 *
 * TC No ve oy tercihi ASLA bu dosyaya yazılmaz.
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

const fs   = require('fs');
const path = require('path');
const { encryptAES, decryptAES } = require('../crypto/cryptoUtils');

const LOG_DIR  = path.resolve(__dirname, '..', '..', 'data');
const LOG_PATH = path.join(LOG_DIR, 'audit.log.enc');

if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

/**
 * Tek denetim kaydını şifreleyip diske ekler.
 * @param {{ blockId, anonymousToken, currentHash, timestamp }} entry
 */
const appendEntry = (entry) => {
  try {
    const encrypted = encryptAES(JSON.stringify(entry));
    fs.appendFileSync(LOG_PATH, JSON.stringify(encrypted) + '\n', 'utf8');
  } catch (err) {
    // Log hatası ölümcül değil — oy zaten DB'ye kaydedildi
    console.error('[AuditService] Log yazma hatası:', err.message);
  }
};

/**
 * Tüm şifreli kayıtları okur ve çözer.
 * @returns {object[]}
 */
const readAll = () => {
  if (!fs.existsSync(LOG_PATH)) return [];
  return fs.readFileSync(LOG_PATH, 'utf8')
    .split('\n').filter(Boolean)
    .map((line) => {
      try {
        const { iv, authTag, ciphertext } = JSON.parse(line);
        return JSON.parse(decryptAES(iv, authTag, ciphertext));
      } catch {
        return { error: 'Şifre çözme başarısız — bozuk kayıt' };
      }
    });
};

/**
 * Ham (şifreli) kayıtları döner — "dosya çalınırsa okunamaz" demonstrasyonu.
 * @returns {object[]}
 */
const readAllEncrypted = () => {
  if (!fs.existsSync(LOG_PATH)) return [];
  return fs.readFileSync(LOG_PATH, 'utf8')
    .split('\n').filter(Boolean)
    .map((line) => { try { return JSON.parse(line); } catch { return { error: 'parse hatası' }; } });
};

module.exports = { appendEntry, readAll, readAllEncrypted };
