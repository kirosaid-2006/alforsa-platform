const { Job, sequelize } = require('../models');
const { getActiveCategories, getAllGovernorates } = require('../utils/lookupCache');

exports.index = async (req, res) => {
    try {
        const [categoryRows, countRows, governorates] = await Promise.all([
            getActiveCategories(),
            Job.findAll({
                attributes: [
                    'category_id',
                    [sequelize.fn('COUNT', sequelize.col('id')), 'cnt']
                ],
                where: { status: 'published' },
                group: ['category_id'],
                raw: true
            }),
            getAllGovernorates()
        ]);

        const countMap = new Map(
            countRows.map(r => [Number(r.category_id), parseInt(r.cnt, 10) || 0])
        );

        const categories = categoryRows.map(cat => ({
            ...cat,
            jobs_count: countMap.get(Number(cat.id)) || 0
        }));

        res.render('pages/home', {
            title: 'الرئيسية',
            path: '/',
            categories,
            governorates
        });
    } catch (error) {
        console.error('Home controller error:', error);
        res.status(500).send('Server Error');
    }
};

exports.about = (req, res) => {
    res.render('pages/about', {
        title: 'من نحن',
        path: '/about'
    });
};

exports.faq = (req, res) => {
    res.render('pages/faq', {
        title: 'الأسئلة الشائعة',
        path: '/faq'
    });
};
