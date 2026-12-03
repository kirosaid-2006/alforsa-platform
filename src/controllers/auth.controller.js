const { User, Role, Governorate, Category, sequelize } = require('../models');
const { Op } = require('sequelize');

exports.showRegister = async (req, res) => {
    try {
        const governorates = await Governorate.findAll({ order: [['sort_order', 'ASC'], ['name', 'ASC']] });
        const categories = await Category.findAll({ order: [['sort_order', 'ASC']] });
        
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

        // Convert Arabic numerals to English numerals
        const toEnglishNumbers = (str) => {
            if (!str) return str;
            const arabicNumbers = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
            return str.replace(/[٠-٩]/g, w => arabicNumbers.indexOf(w));
        };

        national_id = toEnglishNumbers((national_id || '').trim());
        phone = toEnglishNumbers((phone || '').trim());
        whatsapp_phone = toEnglishNumbers((whatsapp_phone || '').trim());
        email = email ? email.trim().toLowerCase() : null;
        full_name = full_name ? full_name.trim() : full_name;

        // Basic validations
        if (password !== confirm_password) {
            req.flash('error', 'كلمات المرور غير متطابقة.');
            return res.redirect('/auth/register');
        }

        if (national_id.length !== 14) {
            req.flash('error', 'الرقم القومي يجب أن يتكون من 14 رقم بالضبط.');
            return res.redirect('/auth/register');
        }

        if (phone.length !== 11 || whatsapp_phone.length !== 11) {
            req.flash('error', 'رقم الهاتف ورقم الواتساب يجب أن يتكونا من 11 رقم بالضبط.');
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
            governorate_id,
            city,
            detailed_address,
            church_name,
            qualification,
            college_institute,
            specialization,
            employment_status,
            experience_level,
            last_job_title,
            cv_url: req.file ? `/uploads/cvs/${req.file.filename}` : null,
            role_id: userRole.id,
            consent_save_data: consent_save_data === 'on',
            consent_disclaimer: consent_disclaimer === 'on',
            consent_notifications: consent_notifications === 'on'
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

        // Convert Arabic numerals to English numerals
        const toEnglishNumbers = (str) => {
            if (!str) return str;
            const arabicNumbers = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
            return str.replace(/[٠-٩]/g, w => arabicNumbers.indexOf(w));
        };
        
        login_identifier = toEnglishNumbers(String(login_identifier).trim());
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

exports.logout = (req, res) => {
    req.session.destroy((err) => {
        if (err) console.error('Logout Error:', err);
        res.redirect('/');
    });
};
