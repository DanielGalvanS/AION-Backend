'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'fk_users_auth_users'
        ) THEN
          ALTER TABLE public.users
          ADD CONSTRAINT fk_users_auth_users
          FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
        END IF;
      END$$;
    `);
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.sequelize.query(`
      ALTER TABLE public.users
      DROP CONSTRAINT IF EXISTS fk_users_auth_users;
    `);
    }
};
