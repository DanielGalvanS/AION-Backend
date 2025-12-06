import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import {
    listNotifications,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
    archiveNotification,
    deleteNotification,
    createNotification
} from '../controllers/notificationController.js';

const router = express.Router();

// Aplicar middlewares de autenticación a todas las rutas
router.use(requireAuth);
router.use(attachAppUser);

router.post('/', createNotification);

// Rutas de notificaciones
router.get('/', listNotifications);
router.get('/unread-count', getUnreadCount);
router.patch('/mark-all-read', markAllAsRead);
router.patch('/:id/mark-read', markAsRead);
router.patch('/:id/archive', archiveNotification);
router.delete('/:id', deleteNotification);

export default router;
