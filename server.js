'use strict';

require('dotenv').config();
const express      = require('express');
const path         = require('path');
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
const JWT_SECRET  = process.env.JWT_SECRET || 'gizli_anahtar_123';
const ADMIN_PASS  = process.env.ADMIN_PASSWORD || 'admin123';
const COOKIE_NAME = 'cv_session';

// -- Middleware --
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser()); // Çerezleri okumak için
app.use(express.static(path.join(__dirname, 'public')));

// ── Yetki Kontrolü (Middleware) ──────────────────────────────────────────────
const requireAdmin = (req, res, next) => {
    const token = req.cookies[COOKIE_NAME];
    
    if (!token) {
        return req.path.startsWith('/api/') 
            ? res.status(401).json({ error: 'Giriş gerekli.' }) 
            : res.redirect('/login');
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        // CRITICAL FIX: decoded nesnesini req'e ekle
        req.admin = decoded; 
        next();
    } catch (err) {
        res.clearCookie(COOKIE_NAME, { path: '/' });
        return req.path.startsWith('/api/')
            ? res.status(401).json({ error: 'Oturum geçersiz' })
            : res.redirect('/login');
    }
};
// ── Rotalar (Routes) ─────────────────────────────────────────────────────────

app.post('/api/admin/login', (req, res) => {
    const { password, rememberMe } = req.body;

    if (password === ADMIN_PASS) {
        const token = jwt.sign({ role: 'admin' }, JWT_SECRET, { 
            expiresIn: rememberMe ? '30d' : '2h' 
        });

        // Çerez Ayarları (HTTP ve Localhost için en uyumlu hali)
        res.cookie(COOKIE_NAME, token, {
            httpOnly: true,
            secure: false,      // HTTP kullandığın için FALSE olmalı
            sameSite: 'Lax',    // Yönlendirmelerde çerezin kaybolmaması için
            path: '/',          // Tüm yollarda geçerli olsun
            maxAge: rememberMe ? 30 * 24 * 60 * 60 * 1000 : 2 * 60 * 60 * 1000
        });

        return res.json({ success: true });
    }
    res.status(401).json({ success: false, message: 'Hatalı şifre!' });
});

app.post('/api/admin/logout', (req, res) => {
    res.clearCookie(COOKIE_NAME);
    res.json({ success: true });
});

// 2. Voter API (Herkese Açık)
app.post('/api/vote',      postVote);
app.get('/api/candidates', getCandidates);
app.get('/api/health',     (_req, res) => res.json({ status: 'ok' }));

// 3. Admin API (Korumalı)
app.get('/api/results',       requireAdmin, getResults);
app.get('/api/integrity',     requireAdmin, getIntegrity);
app.get('/api/audit-log',     requireAdmin, getAuditLog);
app.get('/api/audit-log/raw', requireAdmin, getAuditLogRaw);

// 4. Sayfalar
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/admin', requireAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('/login', (req, res) => {
    if (req.cookies[COOKIE_NAME]) return res.redirect('/admin');
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});
app.get('/api/admin/me', requireAdmin, (req, res) => {
    // req.admin var mı diye kontrol ekleyelim
    if (!req.admin) {
        return res.status(401).json({ success: false, message: 'Admin verisi bulunamadı.' });
    }
    
    res.json({ 
        success: true, 
        user: 'Yönetici', 
        role: req.admin.role || 'admin' // Fallback ekledik
    });
});
// ── Hata Yönetimi ────────────────────────────────────────────────────────────
app.use(errorHandler);

app.listen(PORT, () => {
    console.log(`\n🗳  CryptoVote http://localhost:${PORT} üzerinde çalışıyor.`);
});

module.exports = app;
