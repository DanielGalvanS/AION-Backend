'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Crear tabla de permisos
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.permissions (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL UNIQUE,
        resource VARCHAR(50) NOT NULL,
        action VARCHAR(50) NOT NULL,
        description TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(resource, action)
      );
    `);

    // Crear índices para búsquedas eficientes
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_permissions_resource ON public.permissions(resource);
      CREATE INDEX IF NOT EXISTS idx_permissions_name ON public.permissions(name);
    `);

    // Crear tabla de relación roles-permisos
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.role_permissions (
        id SERIAL PRIMARY KEY,
        role public.user_role NOT NULL,
        permission_id INTEGER NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(role, permission_id)
      );
    `);

    // Crear índice para búsquedas por rol
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON public.role_permissions(role);
    `);

    // Insertar permisos base del sistema
    await queryInterface.sequelize.query(`
      INSERT INTO public.permissions (name, resource, action, description) VALUES
      ('dashboard:view', 'dashboard', 'view', 'Ver el dashboard principal'),
      ('logs:view', 'logs', 'view', 'Ver logs del sistema'),
      ('logs:export', 'logs', 'export', 'Exportar logs del sistema'),
      ('notifications:view', 'notifications', 'view', 'Ver notificaciones'),
      ('team:view', 'team', 'view', 'Ver equipos'),
      ('team:manage', 'team', 'manage', 'Administrar equipos (crear, editar, eliminar)'),
      ('team:members', 'team', 'members', 'Gestionar miembros de equipos'),
      ('config:view', 'config', 'view', 'Ver configuración del sistema'),
      ('config:edit', 'config', 'edit', 'Editar configuración del sistema'),
      ('users:view', 'users', 'view', 'Ver lista de usuarios'),
      ('users:create', 'users', 'create', 'Crear nuevos usuarios'),
      ('users:edit', 'users', 'edit', 'Editar usuarios existentes'),
      ('users:delete', 'users', 'delete', 'Eliminar o desactivar usuarios'),
      ('users:roles', 'users', 'roles', 'Cambiar roles de usuarios')
      ON CONFLICT (resource, action) DO NOTHING;
    `);

    // Asignar permisos a roles
    await queryInterface.sequelize.query(`
      -- Permisos para ADMIN (todos)
      INSERT INTO public.role_permissions (role, permission_id)
      SELECT 'admin'::public.user_role, id FROM public.permissions
      ON CONFLICT (role, permission_id) DO NOTHING;

      -- Permisos para MANAGER
      INSERT INTO public.role_permissions (role, permission_id)
      SELECT 'manager'::public.user_role, id FROM public.permissions
      WHERE name IN (
        'dashboard:view',
        'logs:view',
        'logs:export',
        'notifications:view',
        'team:view',
        'team:members',
        'config:view',
        'users:view'
      )
      ON CONFLICT (role, permission_id) DO NOTHING;

      -- Permisos para USER
      INSERT INTO public.role_permissions (role, permission_id)
      SELECT 'user'::public.user_role, id FROM public.permissions
      WHERE name IN (
        'dashboard:view',
        'logs:view',
        'notifications:view',
        'team:view'
      )
      ON CONFLICT (role, permission_id) DO NOTHING;

      -- Permisos para VIEWER
      INSERT INTO public.role_permissions (role, permission_id)
      SELECT 'viewer'::public.user_role, id FROM public.permissions
      WHERE name IN (
        'dashboard:view',
        'notifications:view'
      )
      ON CONFLICT (role, permission_id) DO NOTHING;
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS public.role_permissions;
      DROP TABLE IF EXISTS public.permissions;
    `);
  }
};
