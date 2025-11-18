import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import { requirePermission } from '../middlewares/authorization.js';
import {
    listTasks,
    getTask,
    createTask,
    updateTask,
    deleteTask
} from '../controllers/taskController.js';
import {
    listComments,
    createComment,
    deleteComment
} from '../controllers/taskCommentController.js';
import {
    listAttachments,
    uploadAttachment,
    deleteAttachment
} from '../controllers/taskAttachmentController.js';
import { upload, handleMulterError } from '../middlewares/upload.js';

const router = express.Router();

// Aplicar middlewares de autenticación a todas las rutas
router.use(requireAuth);
router.use(attachAppUser);

// ===== RUTAS DE TAREAS =====
router.get('/', requirePermission('tasks:view'), listTasks);
router.post('/', requirePermission('tasks:create'), createTask);
router.get('/:id', requirePermission('tasks:view'), getTask);
router.put('/:id', requirePermission('tasks:edit'), updateTask);
router.delete('/:id', requirePermission('tasks:delete'), deleteTask);

// ===== RUTAS DE COMENTARIOS =====
router.get('/:taskId/comments', requirePermission('tasks:view'), listComments);
router.post('/:taskId/comments', requirePermission('tasks:view'), createComment);
router.delete('/:taskId/comments/:commentId', requirePermission('tasks:edit'), deleteComment);

// ===== RUTAS DE ARCHIVOS ADJUNTOS =====
router.get('/:taskId/attachments', requirePermission('tasks:view'), listAttachments);
router.post(
    '/:taskId/attachments',
    requirePermission('tasks:edit'),
    upload.single('file'),
    handleMulterError,
    uploadAttachment
);
router.delete('/:taskId/attachments/:attachmentId', requirePermission('tasks:edit'), deleteAttachment);

export default router;
