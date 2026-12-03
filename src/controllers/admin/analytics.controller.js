const { EmploymentOutcome, Job } = require('../../models');
const { Sequelize } = require('sequelize');
const { getActiveCategories } = require('../../utils/lookupCache');

exports.index = async (req, res) => {
    try {
        const [outcomeGroups, categoryHiredGroups, categories] = await Promise.all([
            EmploymentOutcome.findAll({
                attributes: [
                    'outcome',
                    'via_platform',
                    [Sequelize.fn('COUNT', Sequelize.col('id')), 'cnt']
                ],
                group: ['outcome', 'via_platform'],
                raw: true
            }),
            EmploymentOutcome.findAll({
                attributes: [
                    [Sequelize.col('job.category_id'), 'category_id'],
                    [Sequelize.fn('COUNT', Sequelize.col('EmploymentOutcome.id')), 'hired_count']
                ],
                include: [{
                    model: Job,
                    as: 'job',
                    attributes: [],
                    required: true
                }],
                where: { outcome: 'hired' },
                group: [Sequelize.col('job.category_id')],
                raw: true
            }),
            getActiveCategories()
        ]);

        let totalHired = 0;
        let platformHired = 0;
        let rejected = 0;
        let waiting = 0;
        let noContact = 0;
        let totalOutcomes = 0;

        for (const row of outcomeGroups) {
            const count = parseInt(row.cnt, 10) || 0;
            totalOutcomes += count;
            if (row.outcome === 'hired') {
                totalHired += count;
                if (row.via_platform === true || row.via_platform === 1 || row.via_platform === 'true') {
                    platformHired += count;
                }
            } else if (row.outcome === 'rejected') {
                rejected += count;
            } else if (row.outcome === 'waiting') {
                waiting += count;
            } else if (row.outcome === 'no_contact') {
                noContact += count;
            }
        }

        const successRate = totalOutcomes > 0 ? Math.round((totalHired / totalOutcomes) * 100) : 0;

        const surveyStats = totalOutcomes > 0 ? {
            hired: Math.round((totalHired / totalOutcomes) * 100),
            rejected: Math.round((rejected / totalOutcomes) * 100),
            waiting: Math.round((waiting / totalOutcomes) * 100),
            noContact: Math.round((noContact / totalOutcomes) * 100),
        } : null;

        const categoryMap = new Map(categories.map(c => [Number(c.id), c.name]));
        const topCategories = categoryHiredGroups
            .map(row => ({
                name: categoryMap.get(Number(row.category_id)) || 'غير محدد',
                hired_count: parseInt(row.hired_count, 10) || 0
            }))
            .filter(item => item.hired_count > 0)
            .sort((a, b) => b.hired_count - a.hired_count)
            .slice(0, 5);

        res.render('pages/admin/analytics', {
            title: 'إحصائيات التوظيف',
            path: '/admin/analytics',
            totalHired,
            platformHired,
            successRate,
            surveyStats,
            topCategories
        });
    } catch (error) {
        console.error('Analytics Error:', error);
        res.status(500).send('Server Error');
    }
};
