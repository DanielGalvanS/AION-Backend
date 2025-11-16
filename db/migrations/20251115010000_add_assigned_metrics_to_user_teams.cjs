'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      -- Agregar columna assigned_metrics a user_teams
      ALTER TABLE public.user_teams
      ADD COLUMN IF NOT EXISTS assigned_metrics JSONB DEFAULT '[]'::jsonb;

      -- Agregar comentario para documentación
      COMMENT ON COLUMN public.user_teams.assigned_metrics IS
        'Array de nombres de métricas asignadas al miembro en formato JSON';

      -- Agregar columna updated_at si no existe
      ALTER TABLE public.user_teams
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      ALTER TABLE public.user_teams
      DROP COLUMN IF EXISTS assigned_metrics,
      DROP COLUMN IF EXISTS updated_at;
    `);
  }
};
