const express = require('express');
const router = express.Router();
const jobController = require('../controllers/job.controller');
const { isAuthenticated } = require('../middlewares/auth');
const { handleJobImageUpload } = require('../middlewares/upload');
const { publicEdgeCache } = require('../middlewares/cache');

router.get('/', publicEdgeCache(60, 300), jobController.index);
router.get('/quick-submit', jobController.showQuickSubmit);
router.post('/quick-submit', handleJobImageUpload('/jobs/quick-submit'), jobController.quickSubmit);

router.get('/category/:slug', publicEdgeCache(60, 300), jobController.showCategory);
router.get('/:slug', jobController.show);

// AJAX routes (requires auth)
router.post('/:id/apply', isAuthenticated, jobController.apply);
router.post('/:id/report', isAuthenticated, jobController.report);

module.exports = router;
