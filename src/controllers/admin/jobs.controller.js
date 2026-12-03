const { Job, Category, Governorate } = require('../../models');
const { getActiveCategories, getAllGovernorates } = require('../../utils/lookupCache');
const { resolveUploadedFileUrl } = require('../../services/storage.service');

const ADMIN_JOBS_PER_PAGE = 20;

/**
 * Parse salary inputs into integer bounds compatible with Job.salary_min / Job.salary_max.
 * Supports explicit salary_min/salary_max fields and falls back to parsing a legacy "salary" string.
 */
function parseSalaryRange(body) {
    const parseOptInt = (val) => {
        if (val === undefined || val === null || String(val).trim() === '') return null;
        const parsed = parseInt(String(val).replace(/[^0-9]/g, ''), 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    };

    let salaryMin = parseOptInt(body.salary_min);
    let salaryMax = parseOptInt(body.salary_max);

    if (salaryMin === null && salaryMax === null && body.salary) {
        const matches = String(body.salary).match(/\d[\d,]*/g);
        if (matches && matches.length > 0) {
            const nums = matches
                .map((m) => parseInt(m.replace(/,/g, ''), 10))
                .filter((n) => Number.isFinite(n) && n > 0);
            if (nums.length === 1) {
                salaryMin = nums[0];
            } else if (nums.length >= 2) {
                salaryMin = Math.min(nums[0], nums[1]);
                salaryMax = Math.max(nums[0], nums[1]);
            }
        }
    }

    if (salaryMin !== null && salaryMax !== null && salaryMin > salaryMax) {
        [salaryMin, salaryMax] = [salaryMax, salaryMin];
    }

    return { salary_min: salaryMin, salary_max: salaryMax };
}

exports.pending = async (req, res) => {
    try {
        const jobs = await Job.findAll({
            where: { status: 'pending' },
            include: [
                { model: Category, as: 'category' },
                { model: Governorate, as: 'governorate' }
            ],
            order: [['createdAt', 'ASC']]
        });

        res.render('pages/admin/pending', {
            title: 'مراجعة الوظائف',
            path: '/admin/jobs/pending',
            jobs
        });
    } catch (error) {
        console.error('Admin Pending Jobs Error:', error);
        res.status(500).send('Server Error');
    }
};

exports.approve = async (req, res) => {
    try {
        const { id } = req.params;
        const job = await Job.findByPk(id);
        
        if (!job) return res.redirect('/admin/jobs/pending');

        job.status = 'published';
        job.approved_by = req.user.id;
        job.approved_at = new Date();
        job.published_at = new Date();
        
        // Default expiry is 30 days
        const expiryDate = new Date();
        expiryDate.setDate(expiryDate.getDate() + 30);
        job.expires_at = expiryDate;

        await job.save();
        
        req.flash('success', 'تم اعتماد الوظيفة ونشرها بنجاح.');
        res.redirect('/admin/jobs/pending');
    } catch (error) {
        console.error('Approve Job Error:', error);
        req.flash('error', 'حدث خطأ أثناء الاعتماد.');
        res.redirect('/admin/jobs/pending');
    }
};

exports.showCreate = async (req, res) => {
    try {
        const [categories, governorates] = await Promise.all([
            getActiveCategories(),
            getAllGovernorates()
        ]);
        
        res.render('pages/admin/jobs-create', {
            title: 'إضافة وظيفة',
            path: '/admin/jobs/create',
            categories,
            governorates
        });
    } catch (error) {
        console.error('Show Create Job Error:', error);
        res.status(500).send('Server Error');
    }
};

exports.store = async (req, res) => {
    try {
        const { 
            title, company_name, category_id, governorate_id, 
            description, contact_phone, contact_whatsapp,
            qualification, min_experience_years, working_hours 
        } = req.body;
        
        const { salary_min, salary_max } = parseSalaryRange(req.body);
        const slug = title.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-') + '-' + Date.now();
        const imageUrl = await resolveUploadedFileUrl(req.file, 'jobs');

        await Job.create({
            title,
            slug,
            description,
            company_name,
            salary_min,
            salary_max,
            show_salary: Boolean(salary_min || salary_max),
            qualification: qualification || null,
            min_experience_years: min_experience_years !== undefined && min_experience_years !== '' ? parseInt(min_experience_years, 10) : null,
            working_hours: working_hours || null,
            contact_phone,
            contact_whatsapp: contact_whatsapp || null,
            image_url: imageUrl,
            status: 'published', // Admin posts are published immediately
            published_at: new Date(),
            approved_at: new Date(),
            approved_by: req.user.id,
            category_id,
            governorate_id,
            posted_by: req.user.id
        });

        req.flash('success', 'تم نشر الوظيفة بنجاح!');
        res.redirect('/admin/jobs/create');
    } catch (error) {
        console.error('Store Job Error:', error);
        req.flash('error', 'حدث خطأ أثناء حفظ الوظيفة.');
        res.redirect('/admin/jobs/create');
    }
};

exports.reject = async (req, res) => {
    try {
        const { id } = req.params;
        const job = await Job.findByPk(id);
        
        if (!job) return res.redirect('/admin/jobs/pending');

        job.status = 'rejected';
        job.rejection_reason = 'تم الرفض بواسطة الإدارة';
        await job.save();
        
        req.flash('success', 'تم رفض الوظيفة.');
        res.redirect('/admin/jobs/pending');
    } catch (error) {
        console.error(error);
        res.redirect('/admin/jobs/pending');
    }
};

exports.reports = async (req, res) => {
    try {
        const { Report, User } = require('../../models');
        const reports = await Report.findAll({
            include: [
                { model: Job, as: 'job' },
                { model: User, as: 'user', attributes: ['full_name', 'email'] }
            ],
            order: [['createdAt', 'DESC']]
        });

        res.render('pages/admin/reports', {
            title: 'بلاغات المستخدمين',
            path: '/admin/reports',
            reports
        });
    } catch (error) {
        console.error('Fetch Reports Error:', error);
        res.status(500).send('Server Error');
    }
};

exports.resolveReport = async (req, res) => {
    try {
        const { Report } = require('../../models');
        const { id } = req.params;
        const report = await Report.findByPk(id);
        
        if (report) {
            report.status = 'resolved';
            await report.save();
            req.flash('success', 'تم تحديد البلاغ كمحلول.');
        }
        res.redirect('/admin/reports');
    } catch (error) {
        console.error('Resolve Report Error:', error);
        res.redirect('/admin/reports');
    }
};

exports.deleteReport = async (req, res) => {
    try {
        const { Report } = require('../../models');
        const { id } = req.params;
        await Report.destroy({ where: { id } });
        req.flash('success', 'تم حذف البلاغ.');
        res.redirect('/admin/reports');
    } catch (error) {
        console.error('Delete Report Error:', error);
        res.redirect('/admin/reports');
    }
};

exports.index = async (req, res) => {
    try {
        const { category_id, status, page } = req.query;
        const whereClause = {};
        
        if (category_id) whereClause.category_id = category_id;
        if (status) whereClause.status = status;

        const requestedPage = Math.max(1, parseInt(page, 10) || 1);
        const offset = (requestedPage - 1) * ADMIN_JOBS_PER_PAGE;

        const [{ count, rows }, categories] = await Promise.all([
            Job.findAndCountAll({
                where: whereClause,
                attributes: ['id', 'title', 'slug', 'company_name', 'status', 'createdAt', 'category_id', 'governorate_id'],
                include: [
                    { model: Category, as: 'category', attributes: ['id', 'name'] },
                    { model: Governorate, as: 'governorate', attributes: ['id', 'name'] }
                ],
                order: [['createdAt', 'DESC']],
                limit: ADMIN_JOBS_PER_PAGE,
                offset
            }),
            getActiveCategories()
        ]);

        const totalPages = Math.max(1, Math.ceil(count / ADMIN_JOBS_PER_PAGE));

        res.render('pages/admin/jobs-index', {
            title: 'إدارة الوظائف',
            path: '/admin/jobs',
            jobs: rows,
            totalJobs: count,
            totalPages,
            currentPage: Math.min(requestedPage, totalPages),
            categories,
            query: req.query
        });
    } catch (error) {
        console.error('Admin Jobs Index Error:', error);
        res.status(500).send('Server Error');
    }
};

exports.edit = async (req, res) => {
    try {
        const { id } = req.params;
        const job = await Job.findByPk(id);
        
        if (!job) {
            req.flash('error', 'الوظيفة غير موجودة');
            return res.redirect('/admin/jobs');
        }

        const [categories, governorates] = await Promise.all([
            getActiveCategories(),
            getAllGovernorates()
        ]);

        res.render('pages/admin/jobs-edit', {
            title: 'تعديل وظيفة',
            path: '/admin/jobs',
            job,
            categories,
            governorates
        });
    } catch (error) {
        console.error('Admin Jobs Edit Error:', error);
        res.redirect('/admin/jobs');
    }
};

exports.update = async (req, res) => {
    try {
        const { id } = req.params;
        const { 
            title, company_name, category_id, governorate_id, 
            description, contact_phone, contact_whatsapp,
            qualification, min_experience_years, working_hours, status
        } = req.body;
        
        const job = await Job.findByPk(id);
        if (!job) {
            req.flash('error', 'الوظيفة غير موجودة');
            return res.redirect('/admin/jobs');
        }

        const { salary_min, salary_max } = parseSalaryRange(req.body);

        job.title = title;
        job.company_name = company_name;
        job.category_id = category_id;
        job.governorate_id = governorate_id;
        job.description = description;
        job.salary_min = salary_min;
        job.salary_max = salary_max;
        job.show_salary = Boolean(salary_min || salary_max);
        job.contact_phone = contact_phone;
        job.contact_whatsapp = contact_whatsapp || null;
        job.qualification = qualification || null;
        job.min_experience_years = min_experience_years !== undefined && min_experience_years !== '' ? parseInt(min_experience_years, 10) : null;
        job.working_hours = working_hours || null;
        job.status = status || job.status;

        if (req.file) {
            const uploadedUrl = await resolveUploadedFileUrl(req.file, 'jobs');
            if (uploadedUrl) {
                job.image_url = uploadedUrl;
            }
        }

        await job.save();

        req.flash('success', 'تم تحديث الوظيفة بنجاح');
        res.redirect('/admin/jobs');
    } catch (error) {
        console.error('Admin Jobs Update Error:', error);
        req.flash('error', 'حدث خطأ أثناء تحديث الوظيفة');
        res.redirect(`/admin/jobs/${req.params.id}/edit`);
    }
};

exports.destroy = async (req, res) => {
    try {
        const { id } = req.params;
        await Job.destroy({ where: { id } });
        req.flash('success', 'تم حذف الوظيفة بنجاح');
        res.redirect('/admin/jobs');
    } catch (error) {
        console.error('Admin Jobs Delete Error:', error);
        req.flash('error', 'حدث خطأ أثناء حذف الوظيفة');
        res.redirect('/admin/jobs');
    }
};
