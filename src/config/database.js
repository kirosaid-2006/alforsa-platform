const { Sequelize } = require('sequelize');
const path = require('path');
require('dotenv').config();

let sequelize;

if (process.env.DB_DIALECT === 'sqlite' || !process.env.DB_DIALECT) {
    const storagePath = process.env.DB_STORAGE || './database/forsa.sqlite';
    const fs = require('fs');
    const dir = path.dirname(path.resolve(storagePath));
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }

    sequelize = new Sequelize({
        dialect: 'sqlite',
        dialectModule: require('sqlite3'),
        storage: storagePath,
        logging: false,
    });
} else {
    // الاتصال بـ PostgreSQL للإنتاج مع إعدادات مستقرة للبيئة السحابية وإعادة المحاولة التلقائية
    const pg = require('pg');
    const pgCommonConfig = {
        dialect: 'postgres',
        dialectModule: pg,
        logging: false,
        pool: {
            max: 3,
            min: 0,
            acquire: 20000,
            idle: 5000,
            evict: 5000
        },
        retry: {
            max: 3,
            match: [
                /SequelizeConnectionError/,
                /SequelizeConnectionRefusedError/,
                /SequelizeHostNotFoundError/,
                /SequelizeHostNotReachableError/,
                /SequelizeInvalidConnectionError/,
                /SequelizeConnectionTimedOutError/,
                /Connection terminated unexpectedly/,
                /ECONNRESET/,
                /ETIMEDOUT/,
                /EPIPE/
            ]
        }
    };

    if (process.env.DATABASE_URL) {
        sequelize = new Sequelize(process.env.DATABASE_URL, {
            ...pgCommonConfig,
            dialectOptions: {
                keepAlive: true,
                ssl: {
                    require: true,
                    rejectUnauthorized: false
                }
            },
        });
    } else {
        sequelize = new Sequelize({
            host: process.env.DB_HOST,
            port: process.env.DB_PORT,
            username: process.env.DB_USER,
            password: process.env.DB_PASSWORD,
            database: process.env.DB_NAME,
            ...pgCommonConfig,
        });
    }
}

module.exports = sequelize;
