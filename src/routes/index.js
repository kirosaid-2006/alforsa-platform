const express = require('express');
const router = express.Router();
const homeController = require('../controllers/home.controller');
const authRoutes = require('./auth.routes');
const { attachUser } = require('../middlewares/auth');
const { publicEdgeCache } = require('../middlewares/cache');

// Apply global middlewares
router.use(attachUser);

// Home route
router.get('/', publicEdgeCache(60, 300), homeController.index);
router.get('/about', publicEdgeCache(300, 600), homeController.about);
router.get('/faq', publicEdgeCache(300, 600), homeController.faq);

// Feature routes
router.use('/auth', authRoutes);

// Stubs for future implementation
router.use('/jobs', require('./jobs.routes'));
router.use('/user', require('./user.routes'));
router.use('/admin', require('./admin.routes'));
router.use('/employer', require('./employer.routes'));

module.exports = router;
