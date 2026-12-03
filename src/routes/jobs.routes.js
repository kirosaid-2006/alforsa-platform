const express = require('express');
const router = express.Router();
const jobController = require('../controllers/job.controller');
const { isAuthenticated } = require('../middlewares/auth');
const { handleJobImageUpload } = require('../middlewares/upload');
const { publicEdgeCache } = require('../middlewares/cache');
const { createRateLimiter } = require('../middlewares/security');

const quickSubmitLimiter = createRateLimiter({
    windowMs: 60 * 60 * 1000,
    max: 8,
    keyPrefix: 'jobs-quick-submit',
    message: 'تم إرسال إعلانات كثيرة خلال وقت قصير، يرجى المحاولة لاحقاً.',
    redirectTo: '/jobs/quick-submit'
});

const applyLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 30,
    keyPrefix: 'jobs-apply',
    message: 'تم إرسال طلبات كثيرة خلال وقت قصير، يرجى المحاولة بعد دقائق.'
});

const reportLimiter = createRateLimiter({
    windowMs: 60 * 60 * 1000,
    max: 10,
    keyPrefix: 'jobs-report',
    message: 'تم إرسال بلاغات كثيرة خلال وقت قصير، يرجى المحاولة لاحقاً.'
});

router.get('/', publicEdgeCache(60, 300), jobController.index);
router.get('/quick-submit', jobController.showQuickSubmit);
router.post('/quick-submit', quickSubmitLimiter, handleJobImageUpload('/jobs/quick-submit'), jobController.quickSubmit);

router.get('/category/:slug', publicEdgeCache(60, 300), jobController.showCategory);
router.get('/:slug', jobController.show);

// AJAX routes (requires auth)
router.post('/:id/apply', isAuthenticated, applyLimiter, jobController.apply);
router.post('/:id/report', isAuthenticated, reportLimiter, jobController.report);

module.exports = router;
