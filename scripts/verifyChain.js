#!/usr/bin/env node
/**
 * scripts/verifyChain.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Bağımsız hash zinciri bütünlük doğrulayıcısı.
 * Web sunucusu çalışmasa da çalışır — seçim sonrası denetim için idealdir.
 *
 * Kullanım: node scripts/verifyChain.js
 *
 * Çıkış kodları:
 *   0 — zincir sağlam
 *   1 — zincir kırık veya hata oluştu
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

require('dotenv').config({ path: require('path').resolve(__dirname, '..', '.env') });

const { getAllBlocks, closeDb } = require('../src/database/db');
const { verifyChain } = require('../src/crypto/cryptoUtils');

console.log('\n🔍  CryptoVote — Hash Zinciri Bütünlük Doğrulayıcısı');
console.log('════════════════════════════════════════════════════\n');

// sqlite3 async olduğu için Promise chain kullanıyoruz
getAllBlocks()
  .then((blocks) => {
    console.log(`📦  Zincirdeki toplam blok: ${blocks.length}`);

    if (blocks.length === 0) {
      console.log('ℹ️   Henüz oy yok — zincir trivial olarak geçerli.\n');
      return closeDb().finally(() => process.exit(0));
    }

    // ── Blok tablosunu yazdır ─────────────────────────────────────────────
    console.log('\nBlok Zinciri Listesi:');
    console.log('─'.repeat(105));
    console.log(
      'ID'.padEnd(5) +
      'Zaman Damgası'.padEnd(28) +
      'prev_hash (ilk 16)'.padEnd(20) +
      'current_hash (ilk 16)'
    );
    console.log('─'.repeat(105));

    for (const b of blocks) {
      console.log(
        String(b.id).padEnd(5) +
        String(b.timestamp || '').padEnd(28) +
        String(b.prev_hash || '').slice(0, 16).padEnd(20) +
        String(b.current_hash || '').slice(0, 16)
      );
    }

    console.log('─'.repeat(105) + '\n');

    // ── Doğrulama ─────────────────────────────────────────────────────────
    const result = verifyChain(blocks);

    if (result.valid) {
      console.log(`✅  ZİNCİR SAĞLAM — ${result.details}`);
      console.log('\n    Tüm blok hash değerleri yeniden hesaplandı ve doğrulandı.\n');
      return closeDb().finally(() => process.exit(0));
    } else {
      console.error(`❌  BÜTÜNLÜK İHLALİ — ${result.details}`);
      console.error('\n    ⚠️   VERİ TAHRİBATI VEYA SİLME TESPİT EDİLDİ!');
      console.error(`    Kırık Blok ID: ${result.brokenAt}\n`);
      return closeDb().finally(() => process.exit(1));
    }
  })
  .catch((err) => {
    console.error('❌  Veritabanı okunamadı:', err.message);
    closeDb().finally(() => process.exit(1));
  });
