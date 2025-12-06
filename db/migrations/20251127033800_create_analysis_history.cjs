'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.analysis_history (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,

        analysis_type VARCHAR(100),
        parameters JSONB,
        result_summary TEXT,
        anomalies_detected INTEGER,
        details JSONB,

        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_analysis_history_user 
      ON public.analysis_history(user_id);

      CREATE INDEX IF NOT EXISTS idx_analysis_history_created_at 
      ON public.analysis_history(created_at DESC);
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS public.analysis_history;
    `);
  }
};
