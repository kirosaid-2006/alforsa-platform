const { User, Role, sequelize } = require('../models');
const { Op } = require('sequelize');
const { getAllGovernorates, getActiveCategories } = require('../utils/lookupCache');
const { resolveUploadedFileUrl } = require('../services/storage.service');

exports.showRegister = async (req, res) => {
    try {
        const [governorates, categories] = await Promise.all([
            getAllGovernorates(),
            getActiveCategories()
        ]);
        
        res.render('pages/auth/register', {
            title: 'إنشاء حساب جديد',
            path: '/register',
            governorates,
            categories
        });
    } catch (error) {
        console.error(error);
        res.redirect('/');
    }
};

exports.register = async (req, res) => {
    try {
        let {
            full_name, national_id, phone, whatsapp_phone, email, password, confirm_password,
            birth_date, gender, governorate_id, city, detailed_address, church_name, qualification,
            college_institute, specialization, employment_status, experience_level,
            last_job_title, consent_save_data, consent_disclaimer, consent_notifications
        } = req.body;

        // Convert Arabic/Persian numerals and clean mobile formatting/spaces
        const normalizeDigits = (str) => {
            if (!str) return '';
            const arabicNumbers = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
            const persianNumbers = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
            let out = String(str)
                .replace(/[٠-٩]/g, w => arabicNumbers.indexOf(w))
                .replace(/[۰-۹]/g, w => persianNumbers.indexOf(w))
                .replace(/[\u200E\u200F\u202A-\u202E\s\-()]/g, '');
            if (out.startsWith('+20')) out = '0' + out.slice(3);
            else if (out.startsWith('0020')) out = '0' + out.slice(4);
            else if (out.startsWith('20') && out.length === 12) out = '0' + out.slice(2);
            return out;
        };

        national_id = normalizeDigits(national_id);
        phone = normalizeDigits(phone);
        whatsapp_phone = normalizeDigits(whatsapp_phone) || phone;
        email = email ? String(email).trim().toLowerCase() : null;
        if (email === '') email = null;
        full_name = full_name ? String(full_name).trim() : '';
        city = city ? String(city).trim() : '';

        if (!full_name || full_name.length < 2) {
            req.flash('error', 'يرجى إدخال الاسم بالكامل.');
            return res.redirect('/auth/register');
        }

        // Basic validations
        if (!password || password.length < 6) {
            req.flash('error', 'كلمة المرور يجب ألا تقل عن 6 أحرف.');
            return res.redirect('/auth/register');
        }

        if (password !== confirm_password) {
            req.flash('error', 'كلمات المرور غير متطابقة.');
            return res.redirect('/auth/register');
        }

        if (national_id.length !== 14 || !/^\d{14}$/.test(national_id)) {
            req.flash('error', 'الرقم القومي يجب أن يتكون من 14 رقم بالضبط.');
            return res.redirect('/auth/register');
        }

        if (phone.length !== 11 || whatsapp_phone.length !== 11 || !/^\d{11}$/.test(phone) || !/^\d{11}$/.test(whatsapp_phone)) {
            req.flash('error', 'رقم الهاتف ورقم الواتساب يجب أن يتكونا من 11 رقم بالضبط.');
            return res.redirect('/auth/register');
        }

        // Fallback extraction for birth_date and gender from Egyptian National ID (helpful on mobile browsers)
        if ((!birth_date || !/^\d{4}-\d{2}-\d{2}$/.test(birth_date)) && /^[23]\d{13}$/.test(national_id)) {
            const century = national_id.charAt(0) === '2' ? '19' : '20';
            const yy = national_id.substring(1, 3);
            const mm = national_id.substring(3, 5);
            const dd = national_id.substring(5, 7);
            birth_date = `${century}${yy}-${mm}-${dd}`;
        }

        if (!birth_date || !/^\d{4}-\d{2}-\d{2}$/.test(birth_date)) {
            req.flash('error', 'يرجى اختيار تاريخ الميلاد بشكل صحيح.');
            return res.redirect('/auth/register');
        }

        if (!gender && /^[23]\d{13}$/.test(national_id)) {
            gender = (parseInt(national_id.charAt(12), 10) % 2 === 1) ? 'male' : 'female';
        }

        const govIdInt = parseInt(governorate_id, 10);
        if (!govIdInt || !city || !qualification || !employment_status || !experience_level || !gender) {
            req.flash('error', 'يرجى استكمال جميع الحقول الإجبارية المطلوبة.');
            return res.redirect('/auth/register');
        }

        // Check if phone, national_id, or email (case-insensitive) already exists
        const dupConditions = [{ phone }, { national_id }];
        if (email) {
            dupConditions.push(sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email));
        }

        const existingUser = await User.findOne({
            where: {
                [Op.or]: dupConditions
            }
        });

        if (existingUser) {
            if (existingUser.phone === phone) req.flash('error', 'رقم الهاتف مستخدم بالفعل.');
            else if (existingUser.national_id === national_id) req.flash('error', 'الرقم القومي مستخدم بالفعل.');
            else if (email && existingUser.email && existingUser.email.toLowerCase() === email) req.flash('error', 'البريد الإلكتروني مستخدم بالفعل.');
            return res.redirect('/auth/register');
        }

        // Get standard 'user' role
        const userRole = await Role.findOne({ where: { name: 'user' } });
        if (!userRole) {
            req.flash('error', 'حدث خطأ في النظام الداخلي. الدور غير موجود.');
            return res.redirect('/auth/register');
        }

        const cvUrl = await resolveUploadedFileUrl(req.file, 'cvs');

        // Create User
        const newUser = await User.create({
            full_name,
            national_id,
            phone,
            whatsapp_phone,
            email: email || null,
            password_hash: password, // hooked to hash automatically
            birth_date,
            gender,
            governorate_id: govIdInt,
            city,
            detailed_address: detailed_address ? String(detailed_address).trim() : null,
            church_name: church_name ? String(church_name).trim() : null,
            qualification,
            college_institute: college_institute ? String(college_institute).trim() : null,
            specialization: specialization ? String(specialization).trim() : null,
            employment_status,
            experience_level,
            last_job_title: last_job_title ? String(last_job_title).trim() : null,
            cv_url: cvUrl,
            role_id: userRole.id,
            consent_save_data: consent_save_data === 'on' || consent_save_data === 'true' || consent_save_data === true,
            consent_disclaimer: consent_disclaimer === 'on' || consent_disclaimer === 'true' || consent_disclaimer === true,
            consent_notifications: consent_notifications === 'on' || consent_notifications === 'true' || consent_notifications === true
        });

        req.flash('success', 'تم إنشاء الحساب بنجاح! يمكنك الآن تسجيل الدخول.');
        res.redirect('/auth/login');
    } catch (error) {
        console.error('Registration Error:', error);
        req.flash('error', 'حدث خطأ أثناء التسجيل. يرجى التأكد من صحة البيانات (تأكد أن الرقم القومي 14 رقم والهاتف 11 رقم).');
        res.redirect('/auth/register');
    }
};

exports.showLogin = (req, res) => {
    res.render('pages/auth/login', {
        title: 'تسجيل الدخول',
        path: '/login'
    });
};

exports.login = async (req, res) => {
    try {
        let { login_identifier, password } = req.body || {};

        if (!login_identifier || !password) {
            req.flash('error', 'يرجى إدخال رقم الهاتف أو البريد الإلكتروني وكلمة المرور.');
            return res.redirect('/auth/login');
        }

        // Normalize phone numbers or email cleanly
        let rawIdentifier = String(login_identifier).replace(/[\u200E\u200F\u202A-\u202E]/g, '').trim();
        if (!rawIdentifier.includes('@')) {
            const arabicNumbers = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
            const persianNumbers = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
            rawIdentifier = rawIdentifier
                .replace(/[٠-٩]/g, w => arabicNumbers.indexOf(w))
                .replace(/[۰-۹]/g, w => persianNumbers.indexOf(w))
                .replace(/[\s\-()]/g, '');
            if (rawIdentifier.startsWith('+20')) rawIdentifier = '0' + rawIdentifier.slice(3);
            else if (rawIdentifier.startsWith('0020')) rawIdentifier = '0' + rawIdentifier.slice(4);
            else if (rawIdentifier.startsWith('20') && rawIdentifier.length === 12) rawIdentifier = '0' + rawIdentifier.slice(2);
        }

        login_identifier = rawIdentifier;
        const normalizedIdentifier = login_identifier.toLowerCase();

        const user = await User.findOne({
            where: {
                [Op.or]: [
                    { phone: login_identifier },
                    sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), normalizedIdentifier)
                ]
            },
            include: [{ model: Role }]
        });

        if (!user || !user.is_active || user.is_banned) {
            req.flash('error', 'بيانات الدخول غير صحيحة أو الحساب موقوف.');
            return res.redirect('/auth/login');
        }

        const isValid = await user.validPassword(String(password));
        if (!isValid) {
            req.flash('error', 'كلمة المرور غير صحيحة.');
            return res.redirect('/auth/login');
        }

        const roleName = user.Role ? user.Role.name : 'user';
        const firstName = (user.full_name || 'مستخدم').trim().split(/\s+/)[0];

        // Set session
        req.session.user = {
            id: user.id,
            full_name: user.full_name || 'مستخدم',
            role: roleName
        };

        req.flash('success', `مرحباً بك مجدداً ${firstName}`);
        
        const finishLoginRedirect = () => {
            const redirectUrl = req.query.redirect;
            if (redirectUrl && typeof redirectUrl === 'string' && redirectUrl.startsWith('/') && !redirectUrl.startsWith('//')) {
                return res.redirect(redirectUrl);
            }

            if (roleName === 'admin' || roleName === 'super_admin' || roleName === 'moderator') {
                return res.redirect('/admin');
            } else if (roleName === 'employer') {
                return res.redirect('/employer');
            } else {
                return res.redirect('/user/dashboard');
            }
        };

        req.session.save((err) => {
            if (err) {
                console.error('Session save error (retrying once):', err);
                return req.session.save((retryErr) => {
                    if (retryErr) {
                        console.error('Session save retry failed:', retryErr);
                        return res.redirect('/auth/login');
                    }
                    finishLoginRedirect();
                });
            }
            finishLoginRedirect();
        });

    } catch (error) {
        console.error('Login Error:', error);
        req.flash('error', 'حدث خطأ أثناء تسجيل الدخول. يرجى المحاولة مرة أخرى.');
        res.redirect('/auth/login');
    }
};

exports.showForgotPassword = (req, res) => {
    res.render('pages/auth/forgot-password', {
        title: 'استعادة كلمة المرور',
        path: '/auth/forgot-password'
    });
};

exports.logout = (req, res) => {
    req.session.destroy((err) => {
        if (err) console.error('Logout Error:', err);
        res.redirect('/');
    });
};
