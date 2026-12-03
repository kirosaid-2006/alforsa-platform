const { Job, Application, JobContactUnlock, ViewedJob, Category, Governorate, Report, sequelize } = require('../models');
const { Op } = require('sequelize');
const { getActiveCategories, getAllGovernorates } = require('../utils/lookupCache');
const { resolveUploadedFileUrl } = require('../services/storage.service');

const JOBS_PER_PAGE = 8;

const JOB_LIST_ATTRIBUTES = [
    'id',
    'title',
    'slug',
    'company_name',
    'city',
    'qualification',
    'show_salary',
    'salary_min',
    'salary_max',
    'published_at',
    'createdAt',
    'category_id',
    'governorate_id'
];

async function fetchPaginatedJobs(whereClause, requestedPage) {
    const page = Math.max(1, parseInt(requestedPage, 10) || 1);
    const offset = (page - 1) * JOBS_PER_PAGE;

    const [{ count, rows }, categories, governorates] = await Promise.all([
        Job.findAndCountAll({
            where: whereClause,
            attributes: JOB_LIST_ATTRIBUTES,
            include: [
                { model: Category, as: 'category', attributes: ['id', 'name', 'slug'] },
                { model: Governorate, as: 'governorate', attributes: ['id', 'name', 'slug'] }
            ],
            order: [['published_at', 'DESC'], ['createdAt', 'DESC']],
            limit: JOBS_PER_PAGE,
            offset
        }),
        getActiveCategories(),
        getAllGovernorates()
    ]);

    const totalPages = Math.max(1, Math.ceil(count / JOBS_PER_PAGE));

    return {
        jobs: rows,
        totalJobs: count,
        totalPages,
        currentPage: Math.min(page, totalPages),
        categories,
        governorates
    };
}

exports.index = async (req, res) => {
    try {
        const { q, cat, gov, qual, exp, page } = req.query;
        const whereClause = { status: 'published' };
        const likeOp = sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like;

        if (q && q.trim()) {
            const term = q.trim();
            whereClause[Op.or] = [
                { title: { [likeOp]: `%${term}%` } },
                { description: { [likeOp]: `%${term}%` } },
                { company_name: { [likeOp]: `%${term}%` } }
            ];
        }

        if (cat) whereClause.category_id = cat;
        if (gov) whereClause.governorate_id = gov;
        if (qual) whereClause.qualification = qual;
        if (exp) {
            if (exp === 'none') whereClause.min_experience_years = 0;
            else if (exp === '1') whereClause.min_experience_years = { [Op.gte]: 1 };
            else if (exp === '3') whereClause.min_experience_years = { [Op.gte]: 3 };
            else if (exp === '5') whereClause.min_experience_years = { [Op.gte]: 5 };
        }

        const data = await fetchPaginatedJobs(whereClause, page);

        res.render('pages/jobs/index', {
            title: 'الوظائف المتاحة',
            path: '/jobs',
            baseUrl: '/jobs',
            ...data,
            query: req.query
        });
    } catch (error) {
        console.error('Job List Error:', error);
        res.status(500).send('Server Error');
    }
};

exports.show = async (req, res) => {
    try {
        const { slug } = req.params;
        const job = await Job.findOne({
            where: { slug, status: 'published' },
            include: [
                { model: Category, as: 'category' },
                { model: Governorate, as: 'governorate' }
            ]
        });

        if (!job) {
            return res.status(404).render('pages/404', { title: 'الوظيفة غير موجودة', path: '' });
        }

        const ipAddress = req.ip || req.connection.remoteAddress;
        const userId = req.user ? req.user.id : null;
        let hasViewed = false;

        if (userId) {
            const viewRecord = await ViewedJob.findOne({ where: { user_id: userId, job_id: job.id } });
            if (viewRecord) hasViewed = true;
        } else {
            const viewRecord = await ViewedJob.findOne({ where: { ip_address: ipAddress, job_id: job.id } });
            if (viewRecord) hasViewed = true;
        }

        if (!hasViewed) {
            await ViewedJob.create({
                user_id: userId,
                job_id: job.id,
                ip_address: ipAddress
            });
            await job.increment('views_count');
        }

        let hasApplied = false;
        if (req.user) {
            const application = await Application.findOne({
                where: { job_id: job.id, user_id: req.user.id }
            });
            if (application) hasApplied = true;
        }

        res.render('pages/jobs/detail', {
            title: job.title,
            path: '/jobs',
            job,
            hasApplied
        });
    } catch (error) {
        console.error('Job Detail Error:', error);
        res.status(500).send('Server Error');
    }
};

exports.showCategory = async (req, res) => {
    try {
        const { slug } = req.params;
        const category = await Category.findOne({ where: { slug } });
        if (!category) return res.redirect('/jobs');

        const data = await fetchPaginatedJobs(
            { category_id: category.id, status: 'published' },
            req.query.page
        );

        res.render('pages/jobs/index', {
            title: `وظائف ${category.name}`,
            path: '/jobs',
            baseUrl: `/jobs/category/${slug}`,
            categoryName: category.name,
            ...data,
            query: { cat: category.id }
        });
    } catch (error) {
        console.error(error);
        res.status(500).send('Server Error');
    }
};

exports.apply = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: 'يجب تسجيل الدخول أولاً' });
        }

        const jobId = req.params.id;
        const job = await Job.findOne({ where: { id: jobId, status: 'published' } });

        if (!job) {
            return res.status(404).json({ error: 'الوظيفة غير موجودة أو غير متاحة حالياً' });
        }

        const [application, created] = await Application.findOrCreate({
            where: { job_id: job.id, user_id: req.user.id },
            defaults: {
                job_id: job.id,
                user_id: req.user.id,
                status: 'submitted'
            }
        });

        if (created) {
            await job.increment('applications_count');
            await JobContactUnlock.create({
                user_id: req.user.id,
                job_id: job.id,
                application_id: application.id,
                ip_address: req.ip
            });

            return res.json({
                success: true,
                message: 'تم التقديم بنجاح! يمكنك الآن التواصل مع الشركة:',
                phone: job.contact_phone,
                whatsapp: job.contact_whatsapp,
                email: job.contact_email,
                image_url: job.image_url
            });
        } else {
            return res.json({
                success: true,
                message: 'لقد قمت بالتقديم على هذه الوظيفة مسبقاً.',
                phone: job.contact_phone,
                whatsapp: job.contact_whatsapp,
                email: job.contact_email,
                image_url: job.image_url
            });
        }
    } catch (error) {
        console.error('Job Apply Error:', error);
        res.status(500).json({ error: 'حدث خطأ أثناء التقديم' });
    }
};

exports.showQuickSubmit = async (req, res) => {
    try {
        const [categories, governorates] = await Promise.all([
            getActiveCategories(),
            getAllGovernorates()
        ]);
        res.render('pages/jobs/quick-submit', {
            title: 'أعلن عن وظيفة',
            path: '/jobs/quick-submit',
            categories,
            governorates
        });
    } catch (error) {
        console.error(error);
        res.status(500).send('Server Error');
    }
};

exports.quickSubmit = async (req, res) => {
    try {
        const { company_name, contact_phone, contact_whatsapp, title, category_id, governorate_id, description } = req.body;

        if (!company_name || !contact_phone || !title || !category_id || !governorate_id) {
            req.flash('error', 'يرجى ملء جميع الحقول الإجبارية الفردية المطلوبة.');
            return res.redirect('/jobs/quick-submit');
        }

        const rawSlug = title.trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-');
        const slug = `${rawSlug}-${Date.now()}`;

        const jobDescription = description && description.trim() !== ''
            ? description.trim()
            : `تطلب شركة/مصنع (${company_name}) شغل وظيفة (${title}). للمزيد والتواصل المباشر مع مسؤول التوظيف عبر الهاتف والواتساب الموضحين.`;

        const imageUrl = await resolveUploadedFileUrl(req.file, 'jobs');

        await Job.create({
            title: title.trim(),
            slug,
            company_name: company_name.trim(),
            category_id: parseInt(category_id, 10),
            governorate_id: parseInt(governorate_id, 10),
            description: jobDescription,
            contact_phone: contact_phone.trim(),
            contact_whatsapp: contact_whatsapp ? contact_whatsapp.trim() : contact_phone.trim(),
            contact_info: `الهاتف: ${contact_phone.trim()}` + (contact_whatsapp ? ` | واتساب: ${contact_whatsapp.trim()}` : ''),
            image_url: imageUrl,
            status: 'pending',
            source: 'web'
        });

        req.flash('success', 'تم إرسال الوظيفة بنجاح! سيتم مراجعتها من فريق الإدارة ونشرها على الموقع خلال ساعات قادمة.');
        res.redirect('/jobs/quick-submit');
    } catch (error) {
        console.error('Quick Submit Job Error:', error);
        req.flash('error', 'حدث خطأ أثناء إرسال الوظيفة. يرجى المحاولة مرة أخرى.');
        res.redirect('/jobs/quick-submit');
    }
};

exports.report = async (req, res) => {
    try {
        const { reason } = req.body;
        const jobId = req.params.id;

        if (!reason || !reason.trim()) {
            return res.status(400).json({ error: 'يرجى كتابة سبب الإبلاغ' });
        }

        await Report.create({
            job_id: jobId,
            user_id: req.user ? req.user.id : null,
            reason: reason.trim(),
            status: 'pending'
        });

        res.json({ success: true, message: 'تم إرسال البلاغ بنجاح للإدارة لمراجعته.' });
    } catch (error) {
        console.error('Report Error:', error);
        res.status(500).json({ error: 'حدث خطأ أثناء إرسال البلاغ.' });
    }
};
