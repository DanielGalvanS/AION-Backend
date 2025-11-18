'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Crear tabla de archivos adjuntos de tareas
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.task_attachments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
        filename TEXT NOT NULL,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes BIGINT NOT NULL,
        storage_path TEXT NOT NULL,
        uploaded_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        uploaded_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Crear índices para búsquedas eficientes
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_task_attachments_task_id ON public.task_attachments(task_id);
      CREATE INDEX IF NOT EXISTS idx_task_attachments_uploaded_by ON public.task_attachments(uploaded_by);
      CREATE INDEX IF NOT EXISTS idx_task_attachments_uploaded_at ON public.task_attachments(uploaded_at);
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS public.task_attachments;
    `);
  }
};
