'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    // Cambiar related_entity_id de UUID → TEXT
    await queryInterface.sequelize.query(`
      ALTER TABLE public.notifications
      ALTER COLUMN related_entity_id TYPE TEXT
      USING related_entity_id::text;
    `);
  },

  async down(queryInterface, Sequelize) {
    // Revertir TEXT → UUID (solo si todos tus datos siguen siendo UUID reales)
    await queryInterface.sequelize.query(`
      ALTER TABLE public.notifications
      ALTER COLUMN related_entity_id TYPE UUID
      USING related_entity_id::uuid;
    `);
  }
};
