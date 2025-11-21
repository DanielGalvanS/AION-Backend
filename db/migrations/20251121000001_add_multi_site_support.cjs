'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Remover constraint único anterior
    await queryInterface.sequelize.query(`
      ALTER TABLE public.integration_configs
      DROP CONSTRAINT IF EXISTS integration_configs_user_id_integration_type_key;
    `);

    // 2. Agregar nuevos campos para multi-site
    await queryInterface.sequelize.query(`
      ALTER TABLE public.integration_configs
      ADD COLUMN IF NOT EXISTS site_id VARCHAR(100),
      ADD COLUMN IF NOT EXISTS is_default BOOLEAN DEFAULT false;
    `);

    // 3. Migrar datos existentes (marcar como sitio default y extraer site_id)
    await queryInterface.sequelize.query(`
      UPDATE public.integration_configs
      SET
        is_default = true,
        site_id = config->>'site_id'
      WHERE integration_type = 'jira'
        AND site_id IS NULL;
    `);

    // 4. Crear nueva constraint única (user_id + integration_type + site_id)
    await queryInterface.sequelize.query(`
      ALTER TABLE public.integration_configs
      ADD CONSTRAINT integration_configs_unique_site
      UNIQUE(user_id, integration_type, site_id);
    `);

    // 5. Crear índices para búsquedas rápidas
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_integration_default_site
      ON public.integration_configs(user_id, integration_type, is_default)
      WHERE is_default = true;
    `);

    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_integration_site_id
      ON public.integration_configs(user_id, site_id);
    `);

    console.log('✅ Multi-site support migration completed');
  },

  async down(queryInterface, Sequelize) {
    // Revertir cambios
    await queryInterface.sequelize.query(`
      DROP INDEX IF EXISTS idx_integration_site_id;
      DROP INDEX IF EXISTS idx_integration_default_site;
    `);

    await queryInterface.sequelize.query(`
      ALTER TABLE public.integration_configs
      DROP CONSTRAINT IF EXISTS integration_configs_unique_site;
    `);

    await queryInterface.sequelize.query(`
      ALTER TABLE public.integration_configs
      DROP COLUMN IF EXISTS is_default,
      DROP COLUMN IF EXISTS site_id;
    `);

    await queryInterface.sequelize.query(`
      ALTER TABLE public.integration_configs
      ADD CONSTRAINT integration_configs_user_id_integration_type_key
      UNIQUE(user_id, integration_type);
    `);

    console.log('⚠️  Multi-site support migration reverted');
  }
};
