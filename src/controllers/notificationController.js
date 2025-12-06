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
        const {
            title,
            description,
            type,
            related_entity_type,
            related_entity_id
        } = req.body;

        console.log('═══════════════════════════════════════════════════');
        console.log('📝 CREAR NOTIFICACIÓN - INICIO');
        console.log('═══════════════════════════════════════════════════');
        console.log('Usuario ID:', userId);
        console.log('Título:', title);
        console.log('Tipo:', type);
        console.log('Entity Type:', related_entity_type);
        console.log('Entity ID:', related_entity_id);

        if (!title || !description || !type) {
            console.log('❌ Error: Faltan campos obligatorios');
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'Faltan campos obligatorios'
            });
        }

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

        console.log('✅ Notificación creada en DB:', newNotification.id);

        // 🚨 Verificar si debe notificar a Slack
        console.log('───────────────────────────────────────────────────');
        console.log('🔍 VERIFICANDO CONDICIONES PARA SLACK');
        console.log('───────────────────────────────────────────────────');
        console.log('type === "system"?', type === "system");
        console.log('related_entity_type === "log"?', related_entity_type === "log");

        const shouldNotifySlack = type === "system" && related_entity_type === "log";

        console.log('🎯 ¿Enviar a Slack?', shouldNotifySlack);

        if (shouldNotifySlack) {
            console.log('───────────────────────────────────────────────────');
            console.log('📢 PREPARANDO ENVÍO A SLACK');
            console.log('───────────────────────────────────────────────────');

            const slackText = `🚨 *Nueva anomalía crítica detectada*\n\n*${title}*\n${description}\n\n_ID: ${newNotification.id}_`;
            const channel = process.env.SLACK_CHANNEL_ID || "C0A0T9TEAR2";

            console.log('📤 Canal Slack:', channel);
            console.log('📝 Token configurado:', process.env.SLACK_BOT_TOKEN ? 'SÍ' : 'NO');
            console.log('📄 Mensaje a enviar:', slackText);

            try {
                console.log('🚀 Llamando a sendSlackMessage...');
                const slackResult = await sendSlackMessage(slackText, channel);
                
                if (slackResult) {
                    console.log('✅ ¡Mensaje enviado exitosamente a Slack!');
                } else {
                    console.log('❌ sendSlackMessage retornó false');
                }
            } catch (slackError) {
                console.error('🔥 ERROR AL ENVIAR A SLACK:');
                console.error('Mensaje de error:', slackError.message);
                console.error('Stack:', slackError.stack);
                // No fallar la creación de notificación si Slack falla
            }
        } else {
            console.log('⏭️  No se requiere notificación a Slack');
            console.log('   - type:', type);
            console.log('   - related_entity_type:', related_entity_type);
        }

        console.log('═══════════════════════════════════════════════════');
        console.log('📝 CREAR NOTIFICACIÓN - FIN');
        console.log('═══════════════════════════════════════════════════\n');

        res.status(201).json(newNotification);

    } catch (error) {
        console.error("❌ ERROR GENERAL CREANDO NOTIFICACIÓN:");
        console.error(error);
        res.status(500).json({
            error: "INTERNAL_SERVER_ERROR",
            message: error.message
        });
    }
}