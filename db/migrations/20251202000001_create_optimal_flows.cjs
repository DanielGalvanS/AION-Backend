'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.optimal_flows (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_key VARCHAR(50) NOT NULL UNIQUE,
        name VARCHAR(200),
        states JSONB NOT NULL,
        target_metrics JSONB,
        created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_optimal_flows_project_key
      ON public.optimal_flows(project_key);

      COMMENT ON TABLE public.optimal_flows IS 'Configuración de flujos óptimos de workflow por proyecto';
      COMMENT ON COLUMN public.optimal_flows.states IS 'Array de estados con targetTimeHours y wipLimit';
      COMMENT ON COLUMN public.optimal_flows.target_metrics IS 'Métricas objetivo: avgCycleTime, throughput, flowEfficiency';
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS public.optimal_flows;
    `);
  }
};
