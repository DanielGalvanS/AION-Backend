import 'dotenv/config';
import app from './src/app.js';
import { sequelize } from './src/config/database.js';
import config from './src/config/index.js';

const PORT = config.port;

async function start() {
  try {
    await sequelize.authenticate();
    console.log('Conexión a la base de datos establecida.');
  } catch (err) {
    console.error('No se pudo conectar a la base de datos:', err);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`Servidor escuchando en http://localhost:${PORT}`);
  });
}

start();


