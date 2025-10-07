import express from 'express';
import cors from 'cors';

const app = express();

app.use(cors());
app.use(express.json());

// Rutas
import healthRoutes from './routes/health.js';
app.use('/api/health', healthRoutes);

export default app;