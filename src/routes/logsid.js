import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import { requirePermission } from '../middlewares/authorization.js';
import { getLogById } from '../controllers/logsidController.js';

const router = express.Router({ mergeParams: true });

// Aplicar auth middlewares a todas las rutas
router.use(requireAuth);
router.use(attachAppUser);

// Rutas
router.get('/', requirePermission('logs:view'), getLogById);

export default router;