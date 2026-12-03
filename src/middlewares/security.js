const rateBuckets = new Map();
const MAX_TRACKED_KEYS = 2000;

function securityHeaders(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-XSS-Protection', '0');

    if (process.env.NODE_ENV === 'production') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
}

function pruneExpiredBuckets(now) {
    for (const [key, entry] of rateBuckets) {
        if (entry.resetAt <= now) {
            rateBuckets.delete(key);
        }
    }
    while (rateBuckets.size >= MAX_TRACKED_KEYS) {
        const oldestKey = rateBuckets.keys().next().value;
        if (!oldestKey) break;
        rateBuckets.delete(oldestKey);
    }
}

/**
 * Lightweight in-memory rate limiter safe for serverless cold-starts (no background timers).
 */
function createRateLimiter({
    windowMs = 15 * 60 * 1000,
    max = 20,
    keyPrefix = 'rl',
    message = 'تم إرسال طلبات كثيرة خلال وقت قصير، يرجى المحاولة لاحقاً.',
    redirectTo = null
} = {}) {
    return (req, res, next) => {
        const now = Date.now();
        const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
        const bucketKey = `${keyPrefix}:${clientIp}`;

        let entry = rateBuckets.get(bucketKey);
        if (!entry || entry.resetAt <= now) {
            if (rateBuckets.size >= MAX_TRACKED_KEYS) {
                pruneExpiredBuckets(now);
            }
            entry = { count: 1, resetAt: now + windowMs };
            rateBuckets.set(bucketKey, entry);
            return next();
        }

        entry.count += 1;
        if (entry.count <= max) {
            return next();
        }

        const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));

        const wantsJson = req.xhr ||
            (req.headers.accept || '').includes('json') ||
            (req.headers['content-type'] || '').includes('application/json');

        if (wantsJson || !redirectTo) {
            return res.status(429).json({ error: message });
        }

        if (typeof req.flash === 'function') {
            req.flash('error', message);
        }
        return res.redirect(redirectTo);
    };
}

module.exports = {
    securityHeaders,
    createRateLimiter
};
