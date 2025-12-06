'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Agregar columna metadata a la tabla tasks existente
    await queryInterface.sequelize.query(`
      ALTER TABLE public.tasks 
      ADD COLUMN IF NOT EXISTS metadata JSONB;
    `);

    // Crear índice GIN para búsquedas eficientes en JSONB
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_metadata ON public.tasks USING GIN (metadata);
    `);

    console.log('✅ Campo metadata agregado a tabla tasks');
  },

  async down(queryInterface, Sequelize) {
    // Eliminar índice
    await queryInterface.sequelize.query(`
      DROP INDEX IF EXISTS idx_tasks_metadata;
    `);
    
    // Eliminar columna
    await queryInterface.sequelize.query(`
      ALTER TABLE public.tasks 
      DROP COLUMN IF EXISTS metadata;
    `);
    
    console.log('✅ Campo metadata eliminado de tabla tasks');
  }
};