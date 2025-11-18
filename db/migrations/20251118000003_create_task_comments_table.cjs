'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Crear tabla de comentarios de tareas
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.task_comments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
        author_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Crear índices para búsquedas eficientes
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_task_comments_task_id ON public.task_comments(task_id);
      CREATE INDEX IF NOT EXISTS idx_task_comments_author_id ON public.task_comments(author_id);
      CREATE INDEX IF NOT EXISTS idx_task_comments_created_at ON public.task_comments(created_at);
    `);

    // Crear trigger para actualizar updated_at automáticamente
    await queryInterface.sequelize.query(`
      CREATE OR REPLACE FUNCTION update_task_comments_updated_at()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      CREATE TRIGGER trigger_update_task_comments_updated_at
      BEFORE UPDATE ON public.task_comments
      FOR EACH ROW
      EXECUTE FUNCTION update_task_comments_updated_at();
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP TRIGGER IF EXISTS trigger_update_task_comments_updated_at ON public.task_comments;
      DROP FUNCTION IF EXISTS update_task_comments_updated_at;
      DROP TABLE IF EXISTS public.task_comments;
    `);
  }
};
