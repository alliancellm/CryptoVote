/**
 * src/crypto/cryptoUtils.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Tüm kriptografik ilkeller — yalnızca Node.js yerleşik `crypto` modülü.
 * Dış kütüphane YOK.
 *
 * Exports:
 *   hashVoterId(id)                          → SHA-256 hex özeti
 *   deriveAnonymousToken(id)                 → HMAC-SHA256 anonim token
 *   encryptVote(plaintext)                   → RSA-4096-OAEP base64
 *   decryptVote(ciphertext)                  → plaintext
 *   computeBlockHash(data, prevHash, ts)     → SHA-256 hex
 *   verifyChain(blocks)                      → { valid, brokenAt, details }
 *   encryptAES(plaintext)                    → { iv, authTag, ciphertext }
 *   decryptAES(iv, authTag, ciphertext)      → plaintext
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

const crypto = require('crypto');

// ── Anahtar yükleme ───────────────────────────────────────────────────────────
const _loadKey = (envVar) => {
  const b64 = process.env[envVar];
  if (!b64) throw new Error(`Eksik ortam değişkeni: ${envVar}`);
  return Buffer.from(b64, 'base64').toString('utf8');
};

const getPublicKey  = () => _loadKey('RSA_PUBLIC_KEY_B64');
const getPrivateKey = () => _loadKey('RSA_PRIVATE_KEY_B64');

const _getAesKey = () => {
  const hex = process.env.AES_SECRET_HEX;
  if (!hex || hex.length !== 64)
    throw new Error('AES_SECRET_HEX 64 hex karakter (32 byte) olmalı');
  return Buffer.from(hex, 'hex');
};

// ── Seçmen Kimliği ────────────────────────────────────────────────────────────

/**
 * TC No'nun SHA-256 özetini alır. Hiç depolanmaz; sadece özet saklanır.
 * @param {string} voterId
 * @returns {string} hex digest
 */
const hashVoterId = (voterId) => {
  if (!voterId || typeof voterId !== 'string')
    throw new Error('voterId boş olamaz');
  return crypto.createHash('sha256').update(voterId.trim()).digest('hex');
};

/**
 * DÖÇ 1 — Matematiksel Maskeleme (Anonimlik)
 * TC No'dan HMAC-SHA256 ile belirleyici ama geri döndürülemez anonim token üretir.
 * Bu token oy pusulasına değil yalnızca denetim loguna yazılır.
 * @param {string} voterId
 * @returns {string} 64-char hex
 */
const deriveAnonymousToken = (voterId) => {
  const secret = process.env.TOKEN_HMAC_SECRET;
  if (!secret) throw new Error('TOKEN_HMAC_SECRET tanımlı değil');
  return crypto.createHmac('sha256', secret).update(voterId.trim()).digest('hex');
};

// ── RSA-4096 Şifreleme / Çözme ────────────────────────────────────────────────

/**
 * DÖÇ 4 — Dijital Zarf: Oy, seçim kurulunun Public Key'i ile şifrelenir.
 * Veritabanı yöneticisi bile açamaz.
 * @param {string} plaintext
 * @returns {string} base64 ciphertext
 */
const encryptVote = (plaintext) => {
  try {
    return crypto
      .publicEncrypt(
        { key: getPublicKey(), padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
        Buffer.from(plaintext, 'utf8')
      )
      .toString('base64');
  } catch (err) {
    throw new Error(`RSA şifreleme hatası: ${err.message}`);
  }
};

/**
 * Sandık açma aşamasında Private Key ile şifre çözme.
 * Düz metin ASLA kalıcı depolamaya yazılmaz.
 * @param {string} ciphertext base64
 * @returns {string} plaintext
 */
const decryptVote = (ciphertext) => {
  try {
    return crypto
      .privateDecrypt(
        { key: getPrivateKey(), padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
        Buffer.from(ciphertext, 'base64')
      )
      .toString('utf8');
  } catch (err) {
    throw new Error(`RSA çözme hatası: ${err.message}`);
  }
};

// ── SHA-256 Hash Zinciri ──────────────────────────────────────────────────────

/**
 * DÖÇ 5 — Blok Hash Hesaplama:
 *   H_n = SHA256(encrypted_vote_n || prev_hash || timestamp)
 * @param {string} encryptedVote  base64 ciphertext
 * @param {string} prevHash       önceki bloğun hash'i ("GENESIS" ilk blok için)
 * @param {string|number} timestamp
 * @returns {string} hex SHA-256
 */
const computeBlockHash = (encryptedVote, prevHash, timestamp) =>
  crypto
    .createHash('sha256')
    .update(`${encryptedVote}${prevHash}${timestamp}`, 'utf8')
    .digest('hex');

/**
 * DÖÇ 5 — Zincirleme Bütünlük Doğrulama:
 * Her bloğun H_n değerini yeniden hesaplar ve saklanandan karşılaştırır.
 * Blok silinirse veya değiştirilirse zincir kırılır.
 * @param {Array} blocks [{id, encrypted_vote, timestamp, prev_hash, current_hash}]
 * @returns {{ valid: boolean, brokenAt: number|null, details: string }}
 */
const verifyChain = (blocks) => {
  if (!blocks || blocks.length === 0)
    return { valid: true, brokenAt: null, details: 'Zincir boş — henüz oy yok.' };

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const expectedPrev = i === 0 ? 'GENESIS' : blocks[i - 1].current_hash;

    if (b.prev_hash !== expectedPrev) {
      return {
        valid    : false,
        brokenAt : b.id,
        details  : `Blok #${b.id}: prev_hash uyuşmuyor — beklenen "${String(expectedPrev).slice(0, 16)}…", bulunan "${String(b.prev_hash || '').slice(0, 16)}…"`,
      };
    }

    const recomputed = computeBlockHash(b.encrypted_vote, b.prev_hash, b.timestamp);
    if (recomputed !== b.current_hash) {
      return {
        valid    : false,
        brokenAt : b.id,
        details  : `Blok #${b.id}: current_hash uyuşmuyor — veri değiştirilmiş veya blok silinmiş!`,
      };
    }
  }

  return { valid: true, brokenAt: null, details: `${blocks.length} blok doğrulandı. Zincir sağlam.` };
};

// ── AES-256-GCM Dinlenme Şifreleme ───────────────────────────────────────────

/**
 * DÖÇ 3 — Log/Yedek Dosyası AES-256-GCM Şifreleme:
 * Denetim logu diske şifreli yazılır. Çalınsa bile okunamaz.
 * @param {string} plaintext
 * @returns {{ iv: string, authTag: string, ciphertext: string }} hepsi hex
 */
const encryptAES = (plaintext) => {
  const key     = _getAesKey();
  const iv      = crypto.randomBytes(12);               // GCM için 96-bit IV
  const cipher  = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc     = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    iv        : iv.toString('hex'),
    authTag   : cipher.getAuthTag().toString('hex'),
    ciphertext: enc.toString('hex'),
  };
};

/**
 * AES-256-GCM Şifre Çözme
 * @param {string} iv        hex
 * @param {string} authTag   hex
 * @param {string} ciphertext hex
 * @returns {string} plaintext
 */
const decryptAES = (iv, authTag, ciphertext) => {
  const key      = _getAesKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
  decipher.setAuthTag(Buffer.from(authTag, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'hex')),
    decipher.final(),
  ]).toString('utf8');
};

module.exports = {
  hashVoterId, deriveAnonymousToken,
  encryptVote, decryptVote,
  computeBlockHash, verifyChain,
  encryptAES, decryptAES,
};
