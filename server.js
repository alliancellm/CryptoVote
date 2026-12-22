'use strict';

require('dotenv').config();
const crypto       = require('crypto');
const express      = require('express');
const path         = require('path');
const helmet       = require('helmet');
const morgan       = require('morgan');
const rateLimit    = require('express-rate-limit');
const bcrypt       = require('bcrypt');
const cookieParser = require('cookie-parser'); // Oturum için gerekli
const jwt          = require('jsonwebtoken');   // Oturum için gerekli

// ── Veritabanı ve Controller Entegrasyonu ────────────────────────────────────
const { getDb }    = require('./src/database/db');
getDb();

const { postVote } = require('./src/controllers/voteController');
const {
    getResults, getIntegrity, getAuditLog,
    getAuditLogRaw, getCandidates
} = require('./src/controllers/resultsController');
const errorHandler = require('./src/middleware/errorHandler');

const app  = express();
const PORT = process.env.PORT || 3000;

// -- Ayarlar --
const JWT_SECRET    = process.env.JWT_SECRET || 'gizli_anahtar_123';
const ADMIN_PASS    = process.env.ADMIN_PASSWORD || 'admin123';
const COOKIE_NAME   = 'cv_session';
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';

if (!process.env.JWT_SECRET || !process.env.ADMIN_PASSWORD) {
    console.warn('⚠️  Uyarı: JWT_SECRET veya ADMIN_PASSWORD .env içinde tanımlı değil; varsayılan değer kullanılıyor.');
}

// Sabit zamanlı şifre doğrulama (bcrypt hash veya düz metin .env uyumlu)
const verifyAdminPassword = async (input) => {
    if (typeof input !== 'string' || !input) return false;
    if (/^\$2[aby]\$\d{2}\$/.test(ADMIN_PASS)) {
        return bcrypt.compare(input, ADMIN_PASS);
    }
    const a = crypto.createHash('sha256').update(input).digest();
    const b = crypto.createHash('sha256').update(ADMIN_PASS).digest();
    return crypto.timingSafeEqual(a, b);
};

// -- Rate Limiter'lar --
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Çok fazla başarısız giriş denemesi. Lütfen 15 dakika sonra tekrar deneyin.'
    }
});

const voteLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        error: 'Çok fazla istek gönderildi. Lütfen daha sonra tekrar deneyin.'
    }
});

// -- Middleware --
app.use(helmet({ contentSecurityPolicy: false }));
if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
}
app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: false, limit: '16kb' }));
app.use(cookieParser()); // Çerezleri okumak için

// ── Yetki Kontrolü (Middleware) ──────────────────────────────────────────────
const requireAdmin = (req, res, next) => {
    const token = req.cookies[COOKIE_NAME];

    if (!token) {
        return req.path.startsWith('/api/')
            ? res.status(401).json({ success: false, error: 'Giriş gerekli.' })
            : res.redirect('/login');
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.admin = decoded;
        next();
    } catch (err) {
        res.clearCookie(COOKIE_NAME, { path: '/' });
        return req.path.startsWith('/api/')
            ? res.status(401).json({ success: false, error: 'Oturum geçersiz.' })
            : res.redirect('/login');
    }
};

// Doğrudan /admin.html ve /login.html erişimini koruma / yönlendirme
app.get('/admin.html', requireAdmin, (_req, res) => res.redirect('/admin'));
app.get('/login.html', (_req, res) => res.redirect('/login'));
app.get('/admin/login', (_req, res) => res.redirect('/login'));

app.use(express.static(path.join(__dirname, 'public')));

// ── Rotalar (Routes) ─────────────────────────────────────────────────────────

app.post('/api/admin/login', loginLimiter, async (req, res, next) => {
    try {
        const { password, rememberMe } = req.body || {};

        if (await verifyAdminPassword(password)) {
            const token = jwt.sign({ role: 'admin' }, JWT_SECRET, {
                expiresIn: rememberMe ? '30d' : '2h'
            });

            res.cookie(COOKIE_NAME, token, {
                httpOnly: true,
                secure: COOKIE_SECURE,
                sameSite: 'lax',
                path: '/',
                maxAge: rememberMe ? 30 * 24 * 60 * 60 * 1000 : 2 * 60 * 60 * 1000
            });

            return res.json({ success: true });
        }
        return res.status(401).json({ success: false, message: 'Hatalı şifre!' });
    } catch (err) {
        next(err);
    }
});

app.post('/api/admin/logout', (_req, res) => {
    res.clearCookie(COOKIE_NAME, { path: '/' });
    res.json({ success: true });
});

// 2. Voter API (Herkese Açık)
app.post('/api/vote',      voteLimiter, postVote);
app.get('/api/candidates', getCandidates);
app.get('/api/health',     (_req, res) => res.json({ status: 'ok' }));

// 3. Admin API (Korumalı)
app.get('/api/results',       requireAdmin, getResults);
app.get('/api/integrity',     requireAdmin, getIntegrity);
app.get('/api/audit-log',     requireAdmin, getAuditLog);
app.get('/api/audit-log/raw', requireAdmin, getAuditLogRaw);
app.get('/api/admin/me',      requireAdmin, (req, res) => {
    if (!req.admin) {
        return res.status(401).json({ success: false, message: 'Admin verisi bulunamadı.' });
    }

    res.json({
        success: true,
        user: 'Yönetici',
        role: req.admin.role || 'admin'
    });
});

// 4. Sayfalar
app.get('/', (_req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/admin', requireAdmin, (_req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('/login', (req, res) => {
    const token = req.cookies[COOKIE_NAME];
    if (token) {
        try {
            jwt.verify(token, JWT_SECRET);
            return res.redirect('/admin');
        } catch (_) {
            res.clearCookie(COOKIE_NAME, { path: '/' });
        }
    }
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// ── Hata Yönetimi ────────────────────────────────────────────────────────────
app.use(errorHandler);

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`\n🗳  CryptoVote http://localhost:${PORT} üzerinde çalışıyor.`);
    });
}

module.exports = app;
