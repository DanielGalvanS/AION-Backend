import { Sequelize } from 'sequelize';

const environment = process.env.NODE_ENV || 'development';
const databaseUrl = process.env.SUPABASE_DB_URL;

if (!databaseUrl) {
    throw new Error('Falta la variable de entorno SUPABASE_DB_URL');
}

export const sequelize = new Sequelize(databaseUrl, {
    dialect: 'postgres',
    logging: process.env.SEQUELIZE_LOGGING === 'true' ? console.log : false,
    dialectOptions: {
        ssl: {
            require: true,
            rejectUnauthorized: false,
        },
    },
    pool: {
        max: Number(process.env.DB_POOL_MAX || 10),
        min: Number(process.env.DB_POOL_MIN || 0),
        acquire: Number(process.env.DB_POOL_ACQUIRE || 30000),
        idle: Number(process.env.DB_POOL_IDLE || 10000),
    },
});

console.log(`🗄️  Database connected in ${environment} mode`);