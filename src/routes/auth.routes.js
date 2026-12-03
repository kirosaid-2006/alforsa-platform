const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { isGuest } = require('../middlewares/auth');
const upload = require('../middlewares/upload');
const { createRateLimiter } = require('../middlewares/security');

const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    keyPrefix: 'auth-login',
    message: 'تم تجاوز الحد المسموح لمحاولات الدخول، يرجى المحاولة بعد 15 دقيقة.',
    redirectTo: '/auth/login'
});

const registerLimiter = createRateLimiter({
    windowMs: 60 * 60 * 1000,
    max: 6,
    keyPrefix: 'auth-register',
    message: 'تم إرسال طلبات تسجيل كثيرة من هذا الجهاز، يرجى المحاولة بعد ساعة.',
    redirectTo: '/auth/register'
});

// Handle multer CV upload errors gracefully without crashing with 500
const handleCvUpload = (req, res, next) => {
    upload.uploadCV.single('cv_file')(req, res, (err) => {
        if (err) {
            req.flash('error', err.code === 'LIMIT_FILE_SIZE' ? 'حجم ملف السيرة الذاتية يجب ألا يتجاوز 5 ميجابايت.' : (err.message || 'تعذر رفع الملف، يرجى التأكد من الصيغة.'));
            return res.redirect('/auth/register');
        }
        next();
    });
};

router.get('/register', isGuest, authController.showRegister);
router.post('/register', isGuest, registerLimiter, handleCvUpload, authController.register);

router.get('/login', isGuest, authController.showLogin);
router.post('/login', isGuest, loginLimiter, authController.login);
router.get('/forgot-password', isGuest, authController.showForgotPassword);

router.get('/logout', authController.logout);

module.exports = router;
