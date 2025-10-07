-- Tabla de usuarios
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  role TEXT NOT NULL CHECK (role IN ('administrador', 'supervisor', 'operador')),
  status TEXT NOT NULL DEFAULT 'activo' CHECK (status IN ('activo', 'inactivo')),
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_status ON users(status);

-- Tabla de servidores
CREATE TABLE servers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  env TEXT NOT NULL CHECK (env IN ('dev', 'stg', 'prod')),
  owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_servers_env ON servers(env);

-- Tabla de logs
CREATE TABLE logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registro TEXT NOT NULL,
  fecha TIMESTAMP NOT NULL DEFAULT NOW(),
  urgencia TEXT CHECK (urgencia IN ('Alta', 'Media', 'Baja')),
  encargado TEXT,
  server_id UUID REFERENCES servers(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_logs_fecha ON logs(fecha DESC);
CREATE INDEX idx_logs_urgencia ON logs(urgencia);
CREATE INDEX idx_logs_server ON logs(server_id);