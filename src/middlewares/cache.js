/**
 * Sets Edge CDN Cache-Control headers for anonymous GET requests without flash messages,
 * while guaranteeing logged-in responses and flash notifications are never shared across users.
 */
function publicEdgeCache(sMaxAgeSeconds = 60, staleWhileRevalidateSeconds = 300) {
    return (req, res, next) => {
        const hasSessionUser = Boolean(req.session && req.session.user);
        const hasFlash = Boolean(
            (res.locals.success_messages && res.locals.success_messages.length > 0) ||
            (res.locals.error_messages && res.locals.error_messages.length > 0) ||
            (res.locals.warning_messages && res.locals.warning_messages.length > 0)
        );

        res.vary('Cookie');
        if (req.method === 'GET' && !hasSessionUser && !hasFlash) {
            res.set('Cache-Control', `public, s-maxage=${sMaxAgeSeconds}, stale-while-revalidate=${staleWhileRevalidateSeconds}`);
        } else {
            res.set('Cache-Control', 'private, no-store');
        }
        next();
    };
}

module.exports = { publicEdgeCache };
