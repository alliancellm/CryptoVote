/**
 * src/services/chainService.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Hash zinciri doğrulama ve oy sayımı.
 *
 * runIntegrityCheck() — Private Key gerektirmez, her zaman çağrılabilir.
 * tallyResults()      — Private Key ile şifre çözer, sayım yapar.
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

const { getAllBlocks }              = require('../database/db');
const { verifyChain, decryptVote } = require('../crypto/cryptoUtils');

/**
 * Tam zincir doğrulama — şifre çözme yok.
 * @returns {Promise<{ valid, totalBlocks, brokenAt, details }>}
 */
const runIntegrityCheck = async () => {
  const blocks = await getAllBlocks();
  const result = verifyChain(blocks);
  return {
    ...result,
    totalBlocks: blocks.length,
    blocks     : blocks.map(({ id, timestamp, prev_hash, current_hash }) => ({
      id,
      timestamp,
      prev_hash,
      current_hash,
    })),
  };
};

/**
 * Sandık açma:
 *   1. Hash zinciri doğrulaması (bütünlük kapısı)
 *   2. Her oyu Private Key ile çöz
 *   3. Aday sayımını döndür
 *
 * @returns {Promise<{ chainIntegrity, tally, totalVotes, blocks }>}
 */
const tallyResults = async () => {
  const blocks    = await getAllBlocks();
  const integrity = verifyChain(blocks);

  const candidates = (process.env.CANDIDATES || '')
    .split(',')
    .map(c => c.trim())
    .filter(Boolean);
  const tally      = {};
  candidates.forEach(c => { tally[c] = 0; });

  const detailed = [];

  for (const block of blocks) {
    let decryptedVote = null;
    let decryptError  = null;

    try {
      decryptedVote = decryptVote(block.encrypted_vote);
      if (Object.prototype.hasOwnProperty.call(tally, decryptedVote)) {
        tally[decryptedVote]++;
      } else {
        tally['Bilinmeyen'] = (tally['Bilinmeyen'] || 0) + 1;
      }
    } catch (err) {
      decryptError = err.message;
    }

    detailed.push({
      id           : block.id,
      timestamp    : block.timestamp,
      prev_hash    : block.prev_hash,
      current_hash : block.current_hash,
      decryptedVote,
      decryptError,
    });
  }

  return {
    chainIntegrity: integrity,
    tally,
    totalVotes    : blocks.length,
    blocks        : detailed,
  };
};

module.exports = { runIntegrityCheck, tallyResults };
