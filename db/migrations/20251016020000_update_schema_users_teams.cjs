'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
          CREATE TYPE public.user_role AS ENUM ('admin','manager','user','viewer');
        END IF;
      END$$;
    `);

    // Asegurar existencia de public.users
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.users (
        id UUID PRIMARY KEY,
        display_name TEXT,
        avatar_url TEXT,
        role public.user_role DEFAULT 'user',
        active BOOLEAN DEFAULT TRUE,
        last_activity_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await queryInterface.sequelize.query(`
      ALTER TABLE public.users
      DROP COLUMN IF EXISTS name,
      DROP COLUMN IF EXISTS email,
      DROP COLUMN IF EXISTS phone,
      DROP COLUMN IF EXISTS status,
      DROP COLUMN IF EXISTS auth_user_id;
    `);

    await queryInterface.sequelize.query(`
      ALTER TABLE public.users
      ADD COLUMN IF NOT EXISTS display_name TEXT,
      ADD COLUMN IF NOT EXISTS avatar_url TEXT,
      ADD COLUMN IF NOT EXISTS role public.user_role DEFAULT 'user'::public.user_role,
      ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ,
      ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at::timestamptz;
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.team (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS public.user_teams (
        id SERIAL PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        team_id INT NOT NULL REFERENCES public.team(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        joined_at TIMESTAMPTZ DEFAULT NOW(),
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await queryInterface.sequelize.query(`
      DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
      CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS TRIGGER AS $$
      DECLARE
        v_role public.user_role;
      BEGIN
        BEGIN
          v_role := COALESCE((NEW.raw_user_meta_data->>'role')::public.user_role, 'user'::public.user_role);
        EXCEPTION WHEN OTHERS THEN
          v_role := 'user'::public.user_role;
        END;

        INSERT INTO public.users (id, display_name, avatar_url, role, active, created_at)
        VALUES (
          NEW.id,
          COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
          NEW.raw_user_meta_data->>'avatar_url',
          v_role,
          TRUE,
          NOW()
        )
        ON CONFLICT (id) DO NOTHING;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql SECURITY DEFINER;

      CREATE TRIGGER on_auth_user_created
        AFTER INSERT ON auth.users
        FOR EACH ROW
        EXECUTE FUNCTION public.handle_new_user();
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
      DROP FUNCTION IF EXISTS public.handle_new_user();
    `);

    await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS public.user_teams;
      DROP TABLE IF EXISTS public.team;
    `);

    await queryInterface.sequelize.query(`
      ALTER TABLE public.users
      DROP COLUMN IF EXISTS display_name,
      DROP COLUMN IF EXISTS avatar_url,
      DROP COLUMN IF EXISTS role,
      DROP COLUMN IF EXISTS active,
      DROP COLUMN IF EXISTS last_activity_at,
      DROP COLUMN IF EXISTS updated_at;
    `);

    await queryInterface.sequelize.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
          DROP TYPE public.user_role;
        END IF;
      END$$;
    `);
  }
};
