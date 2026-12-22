/**
 * src/controllers/voteController.js
 * POST /api/vote
 */

'use strict';

const { castVote } = require('../services/voteService');

const postVote = async (req, res, next) => {
  try {
    const { voterId, candidate } = req.body || {};

    if (!voterId || typeof voterId !== 'string' || !/^\d{11}$/.test(voterId.trim()))
      return res.status(400).json({ success: false, error: 'Geçerli bir 11 haneli TC Kimlik No zorunludur.' });

    if (!candidate || typeof candidate !== 'string' || candidate.trim().length === 0)
      return res.status(400).json({ success: false, error: 'candidate zorunludur.' });

    const result = await castVote(voterId.trim(), candidate.trim());

    return res.status(201).json({
      success       : true,
      message       : 'Oy başarıyla kaydedildi.',
      blockId       : result.blockId,
      currentHash   : result.currentHash,
      anonymousToken: result.anonymousToken,
      timestamp     : result.timestamp,
    });

  } catch (err) {
    if (err.message && err.message.startsWith('DOUBLE_VOTE')) {
      return res.status(409).json({
        success: false,
        error  : 'Bu seçmen zaten oy kullanmış. Mükerrer oy reddedildi.',
      });
    }
    next(err);
  }
};

module.exports = { postVote };
