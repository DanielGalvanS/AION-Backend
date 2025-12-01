import { Notification } from '../models/index.js';
import { Op } from 'sequelize';
import { sendSlackMessage } from '../services/slackService.js';


/**
 * GET /api/notifications
 * Lista las notificaciones del usuario actual
 */
export async function listNotifications(req, res) {
    try {
        const userId = req.appUser.id;
        const {
            type,
            read,
            archived,
            limit = 50
        } = req.query;

        const where = {
            user_id: userId
        };

        // Filtros
        if (type) where.type = type;
        if (read !== undefined) where.read = read === 'true';
        if (archived !== undefined) where.archived = archived === 'true';

        // Por defecto no mostrar archivadas
        if (archived === undefined) {
            where.archived = false;
        }

        const notifications = await Notification.findAll({
            where,
            limit: parseInt(limit),
            order: [['created_at', 'DESC']]
        });

        // Contar no leídas
        const unreadCount = await Notification.count({
            where: {
                user_id: userId,
                read: false,
                archived: false
            }
        });

        res.json({
            notifications,
            unread_count: unreadCount
        });
    } catch (error) {
        console.error('Error listando notificaciones:', error);
        res.status(500).json({
            message: 'Error al obtener notificaciones',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * GET /api/notifications/unread-count
 * Obtiene el contador de notificaciones no leídas
 */
export async function getUnreadCount(req, res) {
    try {
        const userId = req.appUser.id;

        const unreadCount = await Notification.count({
            where: {
                user_id: userId,
                read: false,
                archived: false
            }
        });

        res.json({ unread_count: unreadCount });
    } catch (error) {
        console.error('Error obteniendo contador de no leídas:', error);
        res.status(500).json({
            message: 'Error al obtener contador',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * PATCH /api/notifications/:id/mark-read
 * Marca una notificación como leída
 */
export async function markAsRead(req, res) {
    try {
        const { id } = req.params;
        const userId = req.appUser.id;

        const notification = await Notification.findByPk(id);

        if (!notification) {
            return res.status(404).json({
                message: 'Notificación no encontrada',
                error: 'NOTIFICATION_NOT_FOUND'
            });
        }

        // Verificar que la notificación pertenece al usuario
        if (notification.user_id !== userId) {
            return res.status(403).json({
                message: 'No tienes permiso para modificar esta notificación',
                error: 'FORBIDDEN'
            });
        }

        notification.read = true;
        await notification.save();

        res.json(notification);
    } catch (error) {
        console.error('Error marcando notificación como leída:', error);
        res.status(500).json({
            message: 'Error al marcar notificación',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * PATCH /api/notifications/mark-all-read
 * Marca todas las notificaciones del usuario como leídas
 */
export async function markAllAsRead(req, res) {
    try {
        const userId = req.appUser.id;

        const [updatedCount] = await Notification.update(
            { read: true },
            {
                where: {
                    user_id: userId,
                    read: false
                }
            }
        );

        res.json({
            message: 'Todas las notificaciones marcadas como leídas',
            updated_count: updatedCount
        });
    } catch (error) {
        console.error('Error marcando todas como leídas:', error);
        res.status(500).json({
            message: 'Error al marcar notificaciones',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * PATCH /api/notifications/:id/archive
 * Archiva una notificación
 */
export async function archiveNotification(req, res) {
    try {
        const { id } = req.params;
        const userId = req.appUser.id;

        const notification = await Notification.findByPk(id);

        if (!notification) {
            return res.status(404).json({
                message: 'Notificación no encontrada',
                error: 'NOTIFICATION_NOT_FOUND'
            });
        }

        // Verificar que la notificación pertenece al usuario
        if (notification.user_id !== userId) {
            return res.status(403).json({
                message: 'No tienes permiso para modificar esta notificación',
                error: 'FORBIDDEN'
            });
        }

        notification.archived = true;
        notification.read = true; // Marcar como leída también
        await notification.save();

        res.json(notification);
    } catch (error) {
        console.error('Error archivando notificación:', error);
        res.status(500).json({
            message: 'Error al archivar notificación',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * DELETE /api/notifications/:id
 * Elimina una notificación (opcional - usar con precaución)
 */
export async function deleteNotification(req, res) {
    try {
        const { id } = req.params;
        const userId = req.appUser.id;

        const notification = await Notification.findByPk(id);

        if (!notification) {
            return res.status(404).json({
                message: 'Notificación no encontrada',
                error: 'NOTIFICATION_NOT_FOUND'
            });
        }

        // Verificar que la notificación pertenece al usuario
        if (notification.user_id !== userId) {
            return res.status(403).json({
                message: 'No tienes permiso para eliminar esta notificación',
                error: 'FORBIDDEN'
            });
        }

        await notification.destroy();

        res.json({
            message: 'Notificación eliminada exitosamente'
        });
    } catch (error) {
        console.error('Error eliminando notificación:', error);
        res.status(500).json({
            message: 'Error al eliminar notificación',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * POST /api/notifications
 * Crea una nueva notificación
 */
export async function createNotification(req, res) {
    try {
        const userId = req.appUser.id;

        let {
            title,
            description,
            type,
            related_entity_type,
            related_entity_id
        } = req.body;

        if (!title || !description || !type) {
            return res.status(400).json({
                message: 'Faltan campos obligatorios',
                error: 'VALIDATION_ERROR'
            });
        }

        // 🔥 Normalización crítica
        type = type.toLowerCase();
        if (related_entity_type) {
            related_entity_type = related_entity_type.toLowerCase();
        }
        console.log(">>> DEBUG notification type:", type, "entity:", related_entity_type);

        const newNotification = await Notification.create({
            user_id: userId,
            title,
            description,
            type,
            related_entity_type: related_entity_type || null,
            related_entity_id: related_entity_id || null,
            read: false,
            archived: false
        });

        // 🔥 Integración automática con Slack
        if (type === "system" && related_entity_type === "log") {
            console.log(">>> SLACK: Enviando alerta de anomalía…");
            await sendSlackMessage(
                `🚨 *Nueva anomalía detectada*\n\n` +
                `*Descripción:* ${description}\n` +
                `*ID del Log:* ${related_entity_id}\n`
            );
        }

        res.status(201).json(newNotification);
    } catch (error) {
        console.error('Error creando notificación:', error);
        res.status(500).json({
            message: 'Error al crear notificación',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}
