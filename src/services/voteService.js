/**
 * src/services/voteService.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Oy kullanma iş mantığı — tüm adımlar tek bir SQLite transaksiyonunda.
 *
 * Adımlar:
 *   1. TC No'dan SHA-256 voter_hash üret
 *   2. HMAC-SHA256 anonim token türet (Hafta 12 — DÖÇ 1)
 *   3. Aday doğrulama
 *   4. Seçmen mevcut mu / oy kullandı mı kontrol et (Hafta 12 — Mükerrer Oy)
 *   5. Oyu RSA-4096 ile şifrele (Hafta 14 — DÖÇ 4)
 *   6. Blok hash'ini hesapla (Hafta 14 — DÖÇ 5)
 *   7. votes tablosuna ekle
 *   8. voters.has_voted = 1 güncelle
 *   9. AES denetim loguna yaz (Hafta 13 — DÖÇ 3)
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

const { dbRun, dbGet, getLastBlockHash } = require('../database/db');
const {
  hashVoterId, deriveAnonymousToken,
  encryptVote, computeBlockHash,
} = require('../crypto/cryptoUtils');
const auditService = require('./auditService');

/**
 * castVote — Ana işlem fonksiyonu (async)
 *
 * @param {string} rawVoterId  - Ham TC No (hiç kaydedilmez)
 * @param {string} candidate   - Seçilen aday
 * @returns {Promise<{ blockId, currentHash, anonymousToken, timestamp }>}
 */
const castVote = async (rawVoterId, candidate) => {

  // ── 1. Aday doğrulama ────────────────────────────────────────────────────
  const allowed = (process.env.CANDIDATES || '').split(',').map(c => c.trim());
  if (!allowed.includes(candidate)) {
    const err = new Error(`Geçersiz aday: "${candidate}"`);
    err.statusCode = 400;
    throw err;
  }

  // ── 2. Kimlik özetleri ────────────────────────────────────────────────────
  const voterHash      = hashVoterId(rawVoterId);
  const anonymousToken = deriveAnonymousToken(rawVoterId);  // DÖÇ 1

  // ── 3. Transaksiyonu başlat ───────────────────────────────────────────────
  await dbRun('BEGIN IMMEDIATE');

  try {
    // 4a. Seçmen kaydını bul
    let voter = await dbGet(
      'SELECT id, has_voted FROM voters WHERE voter_hash = ?',
      [voterHash]
    );

    // 4b. İlk kez giriş — otomatik kayıt (demo)
    if (!voter) {
      await dbRun(
        'INSERT INTO voters (voter_hash, has_voted) VALUES (?, 0)',
        [voterHash]
      );
      voter = await dbGet(
        'SELECT id, has_voted FROM voters WHERE voter_hash = ?',
        [voterHash]
      );
    }

    // 4c. Mükerrer oy kontrolü (Hafta 12)
    if (voter.has_voted === 1) {
      const err = new Error('DOUBLE_VOTE: Bu seçmen zaten oy kullanmış.');
      err.statusCode = 409;
      throw err;
    }

    // 5. RSA-4096 şifreleme (Hafta 14 — DÖÇ 4)
    const encryptedVote = encryptVote(candidate);

    // 6. Zincir bağlantısı — önceki hash'i al, mevcut hash'i hesapla (Hafta 14 — DÖÇ 5)
    //    getLastBlockHash() kendi içinde SELECT yapar — transaction içindeyken de çalışır
    const prevHash    = await getLastBlockHash();
    const timestamp   = new Date().toISOString();
    const currentHash = computeBlockHash(encryptedVote, prevHash, timestamp);

    // 7. Blok ekle
    const { lastID } = await dbRun(
      'INSERT INTO votes (encrypted_vote, timestamp, prev_hash, current_hash) VALUES (?, ?, ?, ?)',
      [encryptedVote, timestamp, prevHash, currentHash]
    );

    // 8. Seçmeni "oy kullandı" olarak işaretle
    await dbRun(
      'UPDATE voters SET has_voted = 1 WHERE voter_hash = ?',
      [voterHash]
    );

    // ── Transaksiyonu onayla ─────────────────────────────────────────────
    await dbRun('COMMIT');

    // 9. AES denetim logu (transaksiyonun dışında — başarısız olsa oy geçerlidir)
    auditService.appendEntry({
      blockId      : lastID,
      anonymousToken,
      currentHash,
      timestamp,
    });

    return { blockId: lastID, currentHash, anonymousToken, timestamp };

  } catch (err) {
    // Hata durumunda geri al
    try { await dbRun('ROLLBACK'); } catch (_) { /* görmezden gel */ }
    throw err;
  }
};

module.exports = { castVote };
