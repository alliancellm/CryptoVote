#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs     = require('fs');
const path   = require('path');

const ENV_PATH = path.resolve(__dirname, '..', '.env');

// 1. Anahtarları Oluştur
console.log('⚙️  Generating keys...');
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength  : 4096,
  publicKeyEncoding  : { type: 'spki',  format: 'pem' },
  privateKeyEncoding : { type: 'pkcs8', format: 'pem' },
});

const updates = {
  RSA_PUBLIC_KEY_B64: Buffer.from(publicKey).toString('base64'),
  RSA_PRIVATE_KEY_B64: Buffer.from(privateKey).toString('base64'),
  AES_SECRET_HEX: crypto.randomBytes(32).toString('hex'),
  TOKEN_HMAC_SECRET: crypto.randomBytes(32).toString('hex')
};

// 2. Mevcut Dosyayı Oku ve Güncelle
let envLines = [];
if (fs.existsSync(ENV_PATH)) {
  envLines = fs.readFileSync(ENV_PATH, 'utf8').split('\n');
}

const updatedKeys = new Set();

// Mevcut satırları güncelle
envLines = envLines.map(line => {
  const parts = line.split('=');
  const key = parts[0].trim();
  
  if (updates.hasOwnProperty(key)) {
    updatedKeys.add(key);
    return `${key}=${updates[key]}`;
  }
  return line;
});

// Dosyada bulunmayan yeni anahtarları sona ekle
Object.keys(updates).forEach(key => {
  if (!updatedKeys.has(key)) {
    envLines.push(`${key}=${updates[key]}`);
  }
});

// 3. Dosyaya Yaz
fs.writeFileSync(ENV_PATH, envLines.join('\n'), { mode: 0o600 });

console.log('✅  .env updated successfully (other values preserved).');
