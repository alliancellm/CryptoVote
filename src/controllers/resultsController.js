/**
 * src/controllers/resultsController.js
 * ─────────────────────────────────────────────────────────────────────────────
 * GET /api/results          — Sandık açma (Private Key ile decrypt + sayım)
 * GET /api/integrity        — Sadece zincir doğrulama (decrypt yok)
 * GET /api/candidates       — Aday listesi
 * GET /api/audit-log        — AES çözülmüş denetim kaydı
 * GET /api/audit-log/raw    — Ham şifreli kayıtlar
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

const { runIntegrityCheck, tallyResults } = require('../services/chainService');
const auditService                        = require('../services/auditService');

const getResults = async (req, res, next) => {
  try {
    const data = await tallyResults();
    return res.json({ success: true, ...data });
  } catch (err) { next(err); }
};

const getIntegrity = async (req, res, next) => {
  try {
    const data = await runIntegrityCheck();
    return res.json({ success: true, ...data });
  } catch (err) { next(err); }
};

const getCandidates = (req, res) => {
  const candidates = (process.env.CANDIDATES || '')
    .split(',').map(c => c.trim()).filter(Boolean);
  return res.json({ success: true, candidates });
};

const getAuditLog = (req, res, next) => {
  try {
    return res.json({ success: true, entries: auditService.readAll() });
  } catch (err) { next(err); }
};

const getAuditLogRaw = (req, res, next) => {
  try {
    return res.json({ success: true, entries: auditService.readAllEncrypted() });
  } catch (err) { next(err); }
};

module.exports = { getResults, getIntegrity, getCandidates, getAuditLog, getAuditLogRaw };
