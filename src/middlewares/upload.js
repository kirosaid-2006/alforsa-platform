const multer = require('multer');
const path = require('path');
const fs = require('fs');

const isServerless = Boolean(process.env.VERCEL);

const cvStorage = isServerless
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: function (req, file, cb) {
            const dir = path.join(__dirname, '../../public/uploads/cvs');
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            cb(null, dir);
        },
        filename: function (req, file, cb) {
            const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
            cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
        }
    });

const imageStorage = isServerless
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: function (req, file, cb) {
            const dir = path.join(__dirname, '../../public/uploads/jobs');
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            cb(null, dir);
        },
        filename: function (req, file, cb) {
            const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
            cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
        }
    });

const cvFilter = (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExt = /\.(pdf|doc|docx)$/i.test(ext);
    const allowedMime = /pdf|msword|wordprocessingml|octet-stream/i.test(file.mimetype || '');

    if (allowedExt || allowedMime) {
        return cb(null, true);
    }
    cb(new Error('يسمح فقط بملفات السيرة الذاتية بصيغة PDF أو Word'));
};

const imageFilter = (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExt = /\.(jpeg|jpg|png|gif|webp)$/i.test(ext);
    const allowedMime = /^image\/(jpeg|jpg|png|gif|webp)/i.test(file.mimetype || '');

    if (allowedExt || allowedMime) {
        return cb(null, true);
    }
    cb(new Error('يسمح فقط بالصور (JPEG, PNG, GIF, WEBP)'));
};

const uploadCV = multer({
    storage: cvStorage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: cvFilter
});

const uploadJobImage = multer({
    storage: imageStorage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: imageFilter
});

const handleJobImageUpload = (redirectTarget) => (req, res, next) => {
    uploadJobImage.single('job_image')(req, res, (err) => {
        if (err) {
            const msg = err.code === 'LIMIT_FILE_SIZE'
                ? 'حجم صورة الإعلان يجب ألا يتجاوز 5 ميجابايت.'
                : (err.message || 'تعذر رفع الصورة، يرجى التأكد من صيغة الصورة.');
            req.flash('error', msg);
            const destination = typeof redirectTarget === 'function' ? redirectTarget(req) : redirectTarget;
            return res.redirect(destination);
        }
        next();
    });
};

module.exports = {
    uploadCV,
    uploadJobImage,
    handleJobImageUpload
};
