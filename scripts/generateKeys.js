#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs     = require('fs');
const path   = require('path');

const ENV_PATH     = path.resolve(__dirname, '..', '.env');
const EXAMPLE_PATH = path.resolve(__dirname, '..', '.env.example');

// 1. Anahtarları Oluştur
console.log('⚙️  Generating keys...');
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength  : 4096,
  publicKeyEncoding  : { type: 'spki',  format: 'pem' },
  privateKeyEncoding : { type: 'pkcs8', format: 'pem' },
});

const updates = {
  RSA_PUBLIC_KEY_B64 : Buffer.from(publicKey).toString('base64'),
  RSA_PRIVATE_KEY_B64: Buffer.from(privateKey).toString('base64'),
  AES_SECRET_HEX     : crypto.randomBytes(32).toString('hex'),
  TOKEN_HMAC_SECRET  : crypto.randomBytes(32).toString('hex'),
};

// 2. Mevcut Dosyayı Oku (yoksa .env.example'dan başlat) ve Güncelle
let envLines = [];
if (fs.existsSync(ENV_PATH)) {
  envLines = fs.readFileSync(ENV_PATH, 'utf8').split('\n');
} else if (fs.existsSync(EXAMPLE_PATH)) {
  envLines = fs.readFileSync(EXAMPLE_PATH, 'utf8').split('\n');
}

const updatedKeys = new Set();
let hasJwtSecret = false;

// Mevcut satırları güncelle
envLines = envLines.map(line => {
  const idx = line.indexOf('=');
  if (idx === -1) return line;
  const key = line.slice(0, idx).trim();
  const val = line.slice(idx + 1).trim();

  if (Object.prototype.hasOwnProperty.call(updates, key)) {
    updatedKeys.add(key);
    return `${key}=${updates[key]}`;
  }
  if (key === 'JWT_SECRET') {
    hasJwtSecret = true;
    return val ? line : `JWT_SECRET=${crypto.randomBytes(32).toString('hex')}`;
  }
  return line;
});

// Dosyada bulunmayan yeni anahtarları sona ekle
Object.keys(updates).forEach(key => {
  if (!updatedKeys.has(key)) {
    envLines.push(`${key}=${updates[key]}`);
  }
});
if (!hasJwtSecret) {
  envLines.push(`JWT_SECRET=${crypto.randomBytes(32).toString('hex')}`);
}

// 3. Dosyaya Yaz
fs.writeFileSync(ENV_PATH, envLines.join('\n'), { mode: 0o600 });

console.log('✅  .env updated successfully (other values preserved).');
