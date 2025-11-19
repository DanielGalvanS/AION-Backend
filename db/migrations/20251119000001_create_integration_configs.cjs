'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Crear tabla de configuraciones de integración
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.integration_configs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        integration_type VARCHAR(50) NOT NULL,

        -- Configuración encriptada (JSONB)
        config JSONB NOT NULL,

        status VARCHAR(20) DEFAULT 'active',
        last_sync_at TIMESTAMPTZ,
        error_message TEXT,

        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),

        UNIQUE(user_id, integration_type)
      );
    `);

    // Crear índices
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_integration_user_type
      ON public.integration_configs(user_id, integration_type);

      CREATE INDEX IF NOT EXISTS idx_integration_status
      ON public.integration_configs(status);
    `);

    // Trigger para updated_at
    await queryInterface.sequelize.query(`
      CREATE OR REPLACE FUNCTION update_integration_configs_updated_at()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      CREATE TRIGGER trigger_update_integration_configs_updated_at
      BEFORE UPDATE ON public.integration_configs
      FOR EACH ROW
      EXECUTE FUNCTION update_integration_configs_updated_at();
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP TRIGGER IF EXISTS trigger_update_integration_configs_updated_at ON public.integration_configs;
      DROP FUNCTION IF EXISTS update_integration_configs_updated_at;
      DROP TABLE IF EXISTS public.integration_configs;
    `);
  }
};
