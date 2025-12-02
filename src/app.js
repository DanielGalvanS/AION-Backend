import express from 'express';
import cors from 'cors';
import config from './config/index.js';

// Inicialización
const app = express();

const corsOptions = {
    origin: config.allowedOrigins.length ? config.allowedOrigins : true,
    credentials: true,
};
app.use(cors(corsOptions));
app.use(express.json());

// Rutas existentes
import healthRoutes from './routes/health.js';
import logsRoutes from './routes/logs.js';
import logsmetricsRoutes from './routes/logs-metrics.js';
import anomalystatsRoutes from './routes/anomalystats.js';
import logsidRoutes from './routes/logsid.js'
import dashboardRoutes from './routes/dashboard.js';
import meRoutes from './routes/me.js';
import adminRoutes from './routes/admin.js';
import teamsRoutes from './routes/teams.js';
import usersRoutes from './routes/users.js';

// Nueva ruta IA
import aiRoutes from './routes/ai.js';

// Ruta de chat
import chatRoutes from './routes/chat.js';

// Rutas de tasks y notificaciones
import tasksRoutes from './routes/tasks.js';
import notificationsRoutes from './routes/notifications.js';
import attachmentsRoutes from './routes/attachments.js';

// Integración con Jira
import jiraRoutes from './routes/jira.js';
import integrationsRoutes from './routes/integrations.js';

// Registrar rutas
app.use('/api/health', healthRoutes);
app.use('/api/me', meRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/teams', teamsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/logs', logsRoutes);
app.use('/api/logsmetrics', logsmetricsRoutes);
app.use('/api/anomalystats', anomalystatsRoutes);
app.use('/api/logs/:id', logsidRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/chat', chatRoutes);

import anomalyAnalysisRoutes from './routes/anomalyAnalysis.js';
app.use('/api/anomalies', anomalyAnalysisRoutes);

// Nuevas rutas de tasks y notificaciones
app.use('/api/tasks', tasksRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/attachments', attachmentsRoutes);

// Integración Jira
app.use('/api/jira', jiraRoutes);
app.use('/api/integrations', integrationsRoutes);

// Historial de análisis de anomalias
import analysisHistoryRoutes from './routes/analysisHistory.js';
app.use('/api/analysis', analysisHistoryRoutes);

// Notificaciones de slack
import slackRoutes from "./routes/slack.js";
app.use("/api/slack", slackRoutes);



export default app;
