import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import { requirePermission } from '../middlewares/authorization.js';
import { downloadAttachment } from '../controllers/taskAttachmentController.js';

const router = express.Router();

// Aplicar middlewares de autenticación a todas las rutas
router.use(requireAuth);
router.use(attachAppUser);

// Ruta para descargar archivos
router.get('/:id/download', requirePermission('tasks:view'), downloadAttachment);

export default router;
