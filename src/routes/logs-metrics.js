import express from 'express';
import { getLogsMetrics } from '../controllers/logsmetricsController.js';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import { requirePermission } from '../middlewares/authorization.js';

const router = express.Router();

// Aplicar auth middlewares a todas las rutas
router.use(requireAuth);
router.use(attachAppUser);

// Rutas
router.get('/', requirePermission('logs:view'), getLogsMetrics);

export default router;

