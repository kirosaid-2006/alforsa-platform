const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { isGuest } = require('../middlewares/auth');
const upload = require('../middlewares/upload');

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
router.post('/register', isGuest, handleCvUpload, authController.register);

router.get('/login', isGuest, authController.showLogin);
router.post('/login', isGuest, authController.login);
router.get('/forgot-password', isGuest, authController.showForgotPassword);

router.get('/logout', authController.logout);

module.exports = router;
