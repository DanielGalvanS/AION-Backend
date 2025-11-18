'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Insertar nuevos permisos para el sistema de tareas
    await queryInterface.sequelize.query(`
      INSERT INTO public.permissions (name, resource, action, description) VALUES
      ('tasks:view', 'tasks', 'view', 'Ver tareas'),
      ('tasks:create', 'tasks', 'create', 'Crear tareas'),
      ('tasks:edit', 'tasks', 'edit', 'Editar tareas'),
      ('tasks:delete', 'tasks', 'delete', 'Eliminar tareas'),
      ('tasks:assign', 'tasks', 'assign', 'Asignar tareas a usuarios')
      ON CONFLICT (resource, action) DO NOTHING;
    `);

    // Asignar permisos a roles
    await queryInterface.sequelize.query(`
      -- Permisos para ADMIN (todos los permisos de tareas)
      INSERT INTO public.role_permissions (role, permission_id)
      SELECT 'admin'::public.user_role, id FROM public.permissions
      WHERE name IN ('tasks:view', 'tasks:create', 'tasks:edit', 'tasks:delete', 'tasks:assign')
      ON CONFLICT (role, permission_id) DO NOTHING;

      -- Permisos para MANAGER (todos excepto delete)
      INSERT INTO public.role_permissions (role, permission_id)
      SELECT 'manager'::public.user_role, id FROM public.permissions
      WHERE name IN ('tasks:view', 'tasks:create', 'tasks:edit', 'tasks:assign')
      ON CONFLICT (role, permission_id) DO NOTHING;

      -- Permisos para USER (ver y crear)
      INSERT INTO public.role_permissions (role, permission_id)
      SELECT 'user'::public.user_role, id FROM public.permissions
      WHERE name IN ('tasks:view', 'tasks:create')
      ON CONFLICT (role, permission_id) DO NOTHING;

      -- Permisos para VIEWER (solo ver)
      INSERT INTO public.role_permissions (role, permission_id)
      SELECT 'viewer'::public.user_role, id FROM public.permissions
      WHERE name IN ('tasks:view')
      ON CONFLICT (role, permission_id) DO NOTHING;
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DELETE FROM public.role_permissions
      WHERE permission_id IN (
        SELECT id FROM public.permissions
        WHERE resource = 'tasks'
      );

      DELETE FROM public.permissions
      WHERE resource = 'tasks';
    `);
  }
};
