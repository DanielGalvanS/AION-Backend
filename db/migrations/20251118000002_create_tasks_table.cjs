'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Crear ENUM para status de tareas
    await queryInterface.sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'task_status') THEN
          CREATE TYPE task_status AS ENUM ('pending', 'in_progress', 'completed', 'cancelled');
        END IF;
      END$$;
    `);

    // Crear ENUM para prioridad de tareas
    await queryInterface.sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'task_priority') THEN
          CREATE TYPE task_priority AS ENUM ('low', 'medium', 'high', 'urgent');
        END IF;
      END$$;
    `);

    // Crear tabla de tareas
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.tasks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title TEXT NOT NULL,
        description TEXT,
        status task_status NOT NULL DEFAULT 'pending',
        priority task_priority NOT NULL DEFAULT 'medium',
        assigned_to UUID REFERENCES public.users(id) ON DELETE SET NULL,
        team_id INTEGER REFERENCES public.team(id) ON DELETE SET NULL,
        due_date TIMESTAMPTZ,
        created_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Crear índices para búsquedas eficientes
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_assigned_to ON public.tasks(assigned_to);
      CREATE INDEX IF NOT EXISTS idx_tasks_created_by ON public.tasks(created_by);
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks(status);
      CREATE INDEX IF NOT EXISTS idx_tasks_priority ON public.tasks(priority);
      CREATE INDEX IF NOT EXISTS idx_tasks_team_id ON public.tasks(team_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON public.tasks(due_date);
      CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON public.tasks(created_at);
    `);

    // Crear trigger para actualizar updated_at automáticamente
    await queryInterface.sequelize.query(`
      CREATE OR REPLACE FUNCTION update_tasks_updated_at()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      CREATE TRIGGER trigger_update_tasks_updated_at
      BEFORE UPDATE ON public.tasks
      FOR EACH ROW
      EXECUTE FUNCTION update_tasks_updated_at();
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP TRIGGER IF EXISTS trigger_update_tasks_updated_at ON public.tasks;
      DROP FUNCTION IF EXISTS update_tasks_updated_at;
      DROP TABLE IF EXISTS public.tasks;
      DROP TYPE IF EXISTS task_priority;
      DROP TYPE IF EXISTS task_status;
    `);
  }
};
