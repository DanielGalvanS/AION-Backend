'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.logs (
        id SERIAL PRIMARY KEY,
        partition_key VARCHAR(50),
        row_key VARCHAR(100),
        timestamp TIMESTAMPTZ,
        date DATE,
        event_type VARCHAR(100),
        value DOUBLE PRECISION,
        metric_name VARCHAR(255),
        description TEXT,
        server_name VARCHAR(100),
        client_name VARCHAR(100),
        anomaly INTEGER,
        status INTEGER,
        importance DOUBLE PRECISION,
        created_at TIMESTAMPTZ,
        unix_timestamp BIGINT,
        created_date TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);

        // Índices comunes para filtros y paginación
        await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_logs_created_date_desc ON public.logs (created_date DESC);
      CREATE INDEX IF NOT EXISTS idx_logs_event_type ON public.logs (event_type);
      CREATE INDEX IF NOT EXISTS idx_logs_metric_name ON public.logs (metric_name);
      CREATE INDEX IF NOT EXISTS idx_logs_date ON public.logs (date);
      CREATE INDEX IF NOT EXISTS idx_logs_server_client ON public.logs (server_name, client_name);
      CREATE INDEX IF NOT EXISTS idx_logs_partition_row ON public.logs (partition_key, row_key);
      CREATE INDEX IF NOT EXISTS idx_logs_status_anomaly ON public.logs (status, anomaly);
    `);
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS public.logs;
    `);
    }
};


