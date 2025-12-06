'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Crear ENUM para tipos de notificación
    await queryInterface.sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_type') THEN
          CREATE TYPE notification_type AS ENUM (
            'task_assigned',
            'task_updated',
            'task_completed',
            'task_deleted',
            'mention',
            'system'
          );
        END IF;
      END$$;
    `);

    // Crear tabla de notificaciones
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.notifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        type notification_type NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        read BOOLEAN NOT NULL DEFAULT false,
        archived BOOLEAN NOT NULL DEFAULT false,
        related_entity_type VARCHAR(50),
        related_entity_id UUID,
        metadata JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Crear índices para búsquedas eficientes
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
      CREATE INDEX IF NOT EXISTS idx_notifications_read ON public.notifications(read);
      CREATE INDEX IF NOT EXISTS idx_notifications_archived ON public.notifications(archived);
      CREATE INDEX IF NOT EXISTS idx_notifications_type ON public.notifications(type);
      CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON public.notifications(created_at);
      CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications(user_id, read);
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS public.notifications;
      DROP TYPE IF EXISTS notification_type;
    `);
  }
};
