require('dotenv').config();
const express = require('express');
const path = require('path');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const flash = require('connect-flash');
const expressLayouts = require('express-ejs-layouts');
const methodOverride = require('method-override');
const crypto = require('crypto');
const { Pool } = require('pg');

const { sequelize } = require('./models');
const routes = require('./routes');
const { securityHeaders } = require('./middlewares/security');
const startOutcomeSurveyJob = require('./jobs/outcomeSurvey.job');
const startExpireJobsJob = require('./jobs/expireJobs.job');

const app = express();

// --- Configuration ---
const PORT = process.env.PORT || 3000;

// View Engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));
app.use(expressLayouts);
app.set('layout', 'layouts/main');

// Middlewares
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeaders);
app.use(express.static(path.join(__dirname, '../public'), {
    maxAge: '7d'
}));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride('_method'));

// Protected Vercel Cron endpoint (runs maintenance jobs only; Telegram remains separate)
app.get('/api/cron/daily', async (req, res) => {
    const cronSecret = (process.env.CRON_SECRET || '').trim();
    if (!cronSecret) {
        return res.status(503).json({ error: 'CRON_SECRET is not configured' });
    }

    const expected = Buffer.from(`Bearer ${cronSecret}`);
    const received = Buffer.from(String(req.headers.authorization || ''));
    if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    try {
        const [expireResult, surveyResult] = await Promise.all([
            startExpireJobsJob.run(),
            startOutcomeSurveyJob.run()
        ]);
        return res.json({
            ok: true,
            expired: expireResult,
            surveys: surveyResult
        });
    } catch (error) {
        console.error('❌ [CRON Endpoint] Error:', error);
        return res.status(500).json({ error: 'Cron execution failed' });
    }
});

// Session Store Setup: استخدام Supabase PostgreSQL لحفظ الجلسات بأمان في Vercel Serverless
let sessionStore;
if (process.env.DATABASE_URL) {
    const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
        max: 3,
        idleTimeoutMillis: 5000,
        connectionTimeoutMillis: 10000,
        allowExitOnIdle: true
    });

    // منع انهيار السيرفر عند إغلاق اتصال خامل من قاعدة البيانات
    pool.on('error', (err) => {
        console.error('⚠️ [Session PG Pool] Idle client error handled:', err.message);
    });

    sessionStore = new pgSession({
        pool: pool,
        tableName: 'session',
        createTableIfMissing: false,
        pruneSessionInterval: false
    });
}

// Session & Flash
app.use(session({
    store: sessionStore,
    secret: process.env.SESSION_SECRET || 'forsa-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 30 * 24 * 60 * 60 * 1000,
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production'
    }
}));
app.use(flash());

// Global Variables for Views
app.use((req, res, next) => {
    res.locals.success_messages = req.flash('success');
    res.locals.error_messages = req.flash('error');
    res.locals.warning_messages = req.flash('warning');
    res.locals.user = (req.session && req.session.user) ? req.session.user : null;
    res.locals.pendingSurveys = 0;
    res.locals.notificationCount = 0;
    next();
});

// Routes
app.use('/', routes);

// 404 Handler for unmatched routes
app.use((req, res) => {
    if (req.xhr || (req.headers.accept || '').includes('json')) {
        return res.status(404).json({ error: 'الصفحة غير موجودة' });
    }
    res.status(404).render('pages/404', {
        title: 'الصفحة غير موجودة',
        path: ''
    });
});

// Global Express Error Handler (prevents unhandled crashes / raw 500s)
app.use((err, req, res, next) => {
    console.error('❌ [Unhandled Server Error]:', err);
    if (res.headersSent) {
        return next(err);
    }
    if (req.xhr || (req.headers.accept || '').includes('json')) {
        return res.status(500).json({ error: 'حدث خطأ مؤقت في السيرفر، يرجى المحاولة مرة أخرى.' });
    }
    res.status(500).send(`
        <html lang="ar" dir="rtl"><body style="font-family:sans-serif;text-align:center;padding:4rem;background:#f8fafc;color:#0e3a47;">
            <h2>حدث خطأ مؤقت في الاتصال</h2>
            <p>يرجى إعادة المحاولة بعد لحظات.</p>
            <a href="/" style="display:inline-block;margin-top:1rem;padding:0.75rem 1.5rem;background:#ea580c;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">العودة للرئيسية</a>
        </body></html>
    `);
});

// Cron Jobs
const telegramPullJob = require('./jobs/telegramPull.job');
const runSeeders = require('./seeders');

// On Serverless (Vercel): لا نعيد عمل sync أو seeders لتسريع الاستجابة
if (!process.env.VERCEL) {
    sequelize.sync({ force: false })
        .then(async () => {
            console.log('✅ Database synchronized.');
            await runSeeders(false);
            startOutcomeSurveyJob();
            startExpireJobsJob();
            telegramPullJob.init();
            
            app.listen(PORT, () => {
                console.log(`🚀 Forsa Server running at http://localhost:${PORT}`);
            });
        })
        .catch(err => {
            console.error('❌ Failed to sync database:', err);
        });
}

module.exports = app;
