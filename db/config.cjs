const dotenv = require('dotenv');
dotenv.config();

const sslDialectOptions = {
    ssl: {
        require: true,
        rejectUnauthorized: false,
    },
};

const common = {
    dialect: 'postgres',
    protocol: 'postgres',
    dialectOptions: sslDialectOptions,
    logging: process.env.SEQUELIZE_LOGGING === 'true' ? console.log : false,
};

module.exports = {
    development: {
        url: process.env.SUPABASE_DB_URL,
        ...common,
    },
    test: {
        url: process.env.SUPABASE_DB_URL,
        ...common,
    },
    production: {
        url: process.env.SUPABASE_DB_URL,
        ...common,
    },
};