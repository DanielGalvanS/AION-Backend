'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Crear ENUM para tipos de acción
    await queryInterface.sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'audit_action_type') THEN
          CREATE TYPE audit_action_type AS ENUM (
            'task_created',
            'task_updated',
            'task_deleted',
            'task_assigned',
            'comment_created',
            'comment_deleted',
            'attachment_uploaded',
            'attachment_deleted'
          );
        END IF;
      END$$;
    `);

    // Crear tabla de auditoría
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.audit_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        action audit_action_type NOT NULL,
        entity_type VARCHAR(50) NOT NULL,
        entity_id UUID,
        entity_title TEXT,
        old_values JSONB,
        new_values JSONB,
        ip_address VARCHAR(45),
        user_agent TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Crear índices para búsquedas eficientes
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_type ON public.audit_logs(entity_type);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_id ON public.audit_logs(entity_id);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at);
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS public.audit_logs;
      DROP TYPE IF EXISTS audit_action_type;
    `);
  }
};
