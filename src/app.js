import express from 'express';
import cors from 'cors';
import config from './config/index.js';

const app = express();

const corsOptions = {
    origin: config.allowedOrigins.length ? config.allowedOrigins : true,
    credentials: true,
};
app.use(cors(corsOptions));
app.use(express.json());

// Rutas
import healthRoutes from './routes/health.js';
import logsRoutes from './routes/logs.js';
import dashboardRoutes from './routes/dashboard.js';
import meRoutes from './routes/me.js';

app.use('/api/health', healthRoutes);
app.use('/api/me', meRoutes);
app.use('/api/logs', logsRoutes);
app.use('/api/dashboard', dashboardRoutes);

export default app;