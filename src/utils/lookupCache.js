const { Category, Governorate } = require('../models');

const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes in-memory TTL for static taxonomy lists
let cache = {
    categories: null,
    categoriesAt: 0,
    governorates: null,
    governoratesAt: 0
};

async function getActiveCategories() {
    const now = Date.now();
    if (cache.categories && (now - cache.categoriesAt) < CACHE_TTL_MS) {
        return cache.categories;
    }
    const rows = await Category.findAll({
        where: { is_active: true },
        order: [['sort_order', 'ASC']],
        raw: true
    });
    cache.categories = rows;
    cache.categoriesAt = now;
    return rows;
}

async function getAllGovernorates() {
    const now = Date.now();
    if (cache.governorates && (now - cache.governoratesAt) < CACHE_TTL_MS) {
        return cache.governorates;
    }
    const rows = await Governorate.findAll({
        order: [['sort_order', 'ASC'], ['name', 'ASC']],
        raw: true
    });
    cache.governorates = rows;
    cache.governoratesAt = now;
    return rows;
}

module.exports = {
    getActiveCategories,
    getAllGovernorates
};
