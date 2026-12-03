const {
    User,
    Role,
    Application,
    Job,
    EmploymentOutcome,
    JobContactUnlock,
    TelegramChannel,
    Notification,
    Setting,
    Report,
    AuditLog,
    SavedJob,
    ViewedJob,
    sequelize
} = require('../../models');
const { Op } = require('sequelize');

const ADMIN_USERS_PER_PAGE = 25;

exports.index = async (req, res) => {
    try {
        const { search, qual, college, page } = req.query;
        const whereClause = {};
        const likeOp = sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like;

        if (search) {
            whereClause[Op.or] = [
                { full_name: { [likeOp]: `%${search}%` } },
                { national_id: { [likeOp]: `%${search}%` } },
                { phone: { [likeOp]: `%${search}%` } },
                { email: { [likeOp]: `%${search}%` } }
            ];
        }

        if (qual && qual !== '') {
            whereClause.qualification = qual;
        }

        if (college) {
            whereClause.college_institute = { [likeOp]: `%${college}%` };
        }

        const requestedPage = Math.max(1, parseInt(page, 10) || 1);
        const offset = (requestedPage - 1) * ADMIN_USERS_PER_PAGE;

        const [{ count, rows }, uniqueColleges] = await Promise.all([
            User.findAndCountAll({
                where: whereClause,
                attributes: ['id', 'full_name', 'phone', 'is_banned', 'createdAt', 'role_id'],
                include: [{ model: Role, attributes: ['id', 'name'] }],
                order: [['createdAt', 'DESC']],
                limit: ADMIN_USERS_PER_PAGE,
                offset
            }),
            User.findAll({
                attributes: ['college_institute'],
                where: {
                    college_institute: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: '' }] }
                },
                group: ['college_institute'],
                order: [['college_institute', 'ASC']],
                raw: true
            })
        ]);

        const collegeList = uniqueColleges.map(u => u.college_institute);
        const totalPages = Math.max(1, Math.ceil(count / ADMIN_USERS_PER_PAGE));

        res.render('pages/admin/users', {
            title: 'إدارة المستخدمين',
            path: '/admin/users',
            users: rows,
            totalUsers: count,
            totalPages,
            currentPage: Math.min(requestedPage, totalPages),
            collegeList,
            query: req.query
        });
    } catch (error) {
        console.error('Users Management Error:', error);
        res.status(500).send('Server Error');
    }
};

exports.show = async (req, res) => {
    try {
        const user = await User.findByPk(req.params.id, {
            include: [{ model: Role }]
        });

        if (!user) {
            req.flash('error', 'المستخدم غير موجود.');
            return res.redirect('/admin/users');
        }

        const applications = await Application.findAll({
            where: { user_id: user.id },
            include: [{ model: Job, as: 'job' }],
            order: [['createdAt', 'DESC']]
        });

        const outcomes = await EmploymentOutcome.findAll({
            where: { user_id: user.id },
            include: [{ model: Job, as: 'job' }],
            order: [['createdAt', 'DESC']]
        });

        res.render('pages/admin/user-detail', {
            title: `ملف المستخدم: ${user.full_name}`,
            path: '/admin/users',
            userProfile: user,
            applications,
            outcomes
        });
    } catch (error) {
        console.error('User Detail Error:', error);
        req.flash('error', 'حدث خطأ أثناء جلب بيانات المستخدم.');
        res.redirect('/admin/users');
    }
};

exports.banUser = async (req, res) => {
    try {
        const user = await User.findByPk(req.params.id, { include: [{ model: Role }] });
        if (user) {
            if (req.user && req.user.id === user.id) {
                req.flash('error', 'لا يمكنك حظر حسابك الشخصي.');
                return res.redirect('/admin/users');
            }
            if (user.Role && user.Role.name === 'super_admin') {
                req.flash('error', 'لا يمكن حظر حساب المدير العام.');
                return res.redirect('/admin/users');
            }
            user.is_banned = !user.is_banned;
            await user.save();
            req.flash('success', user.is_banned ? 'تم حظر المستخدم بنجاح.' : 'تم رفع الحظر عن المستخدم بنجاح.');
        }
        res.redirect('/admin/users');
    } catch (error) {
        console.error('Ban User Error:', error);
        req.flash('error', 'حدث خطأ أثناء تنفيذ الإجراء.');
        res.redirect('/admin/users');
    }
};

exports.deleteUser = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const targetId = req.params.id;
        const user = await User.findByPk(targetId, {
            include: [{ model: Role }],
            transaction: t
        });

        if (!user) {
            await t.rollback();
            req.flash('error', 'المستخدم غير موجود.');
            return res.redirect('/admin/users');
        }

        if (req.user && req.user.id === user.id) {
            await t.rollback();
            req.flash('error', 'لا يمكنك حذف حسابك الشخصي أثناء تسجيل الدخول.');
            return res.redirect('/admin/users');
        }

        if (user.Role && user.Role.name === 'super_admin') {
            await t.rollback();
            req.flash('error', 'لا يمكن حذف حساب المدير العام.');
            return res.redirect('/admin/users');
        }

        // Clear foreign key references safely inside transaction
        await Job.update({ posted_by: null }, { where: { posted_by: targetId }, transaction: t });
        await Job.update({ approved_by: null }, { where: { approved_by: targetId }, transaction: t });
        await Application.update({ reviewed_by: null }, { where: { reviewed_by: targetId }, transaction: t });
        await TelegramChannel.update({ added_by: null }, { where: { added_by: targetId }, transaction: t });
        await Setting.update({ user_id: null }, { where: { user_id: targetId }, transaction: t });

        // Delete dependent user-owned records in child-first order
        await JobContactUnlock.destroy({ where: { user_id: targetId }, transaction: t });
        await EmploymentOutcome.destroy({ where: { user_id: targetId }, transaction: t });
        await Application.destroy({ where: { user_id: targetId }, transaction: t });
        await Notification.destroy({ where: { user_id: targetId }, transaction: t });
        await Report.destroy({ where: { user_id: targetId }, transaction: t });
        await AuditLog.destroy({ where: { user_id: targetId }, transaction: t });
        await SavedJob.destroy({ where: { user_id: targetId }, transaction: t });
        await ViewedJob.destroy({ where: { user_id: targetId }, transaction: t });

        await user.destroy({ transaction: t });
        await t.commit();

        req.flash('success', `تم حذف حساب المستخدم (${user.full_name}) نهائياً من النظام.`);
        res.redirect('/admin/users');
    } catch (error) {
        await t.rollback();
        console.error('Delete User Error:', error);
        req.flash('error', 'حدث خطأ أثناء حذف المستخدم.');
        res.redirect('/admin/users');
    }
};
