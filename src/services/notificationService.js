import { Notification, User } from '../models/index.js';
import { Op } from 'sequelize';

/**
 * Extrae menciones del texto usando regex
 * Formato: @NombreUsuario
 * @param {string} text - Texto a analizar
 * @returns {Array<string>} - Array de nombres mencionados
 */
export function extractMentions(text) {
    if (!text) return [];

    // Regex para detectar @menciones
    // Soporta letras, acentos y espacios
    const mentionRegex = /@([A-Za-zÀ-ÿ\s]+?)(?=\s|$|,|\.|\n)/g;
    const mentions = [];
    let match;

    while ((match = mentionRegex.exec(text)) !== null) {
        const mention = match[1].trim();
        if (mention && mention.length > 1) {
            mentions.push(mention);
        }
    }

    return [...new Set(mentions)]; // Eliminar duplicados
}

/**
 * Busca usuarios por nombres mencionados
 * @param {Array<string>} mentions - Array de nombres mencionados
 * @returns {Promise<Array<Object>>} - Array de usuarios encontrados
 */
export async function findUsersByMentions(mentions) {
    if (!mentions || mentions.length === 0) {
        return [];
    }

    try {
        // Buscar usuarios cuyo display_name contenga alguna de las menciones
        const users = await User.findAll({
            where: {
                display_name: {
                    [Op.or]: mentions.map(mention => ({
                        [Op.iLike]: `%${mention}%`
                    }))
                },
                active: true
            },
            attributes: ['id', 'display_name']
        });

        return users;
    } catch (error) {
        console.error('Error buscando usuarios por menciones:', error);
        return [];
    }
}

/**
 * Crea una notificación de tarea asignada
 * @param {Object} task - Objeto de tarea
 * @param {string} assigneeId - ID del usuario asignado
 * @returns {Promise<Object>} - Notificación creada
 */
export async function createTaskAssignedNotification(task, assigneeId) {
    if (!assigneeId || assigneeId === task.created_by) {
        return null; // No crear notificación si se asigna a sí mismo
    }

    try {
        const notification = await Notification.create({
            user_id: assigneeId,
            type: 'task_assigned',
            title: 'Nueva tarea asignada',
            description: `Se te ha asignado la tarea "${task.title}"`,
            related_entity_type: 'task',
            related_entity_id: task.id,
            metadata: {
                task_id: task.id,
                task_title: task.title,
                assigned_by: task.created_by
            }
        });

        return notification;
    } catch (error) {
        console.error('Error creando notificación de tarea asignada:', error);
        return null;
    }
}

/**
 * Crea notificaciones de mención en comentario
 * @param {Object} comment - Objeto de comentario
 * @param {Object} task - Objeto de tarea
 * @param {string} authorId - ID del autor del comentario
 * @returns {Promise<Array<Object>>} - Notificaciones creadas
 */
export async function createMentionNotifications(comment, task, authorId) {
    try {
        const mentions = extractMentions(comment.content);
        if (mentions.length === 0) {
            return [];
        }

        const users = await findUsersByMentions(mentions);
        if (users.length === 0) {
            return [];
        }

        const author = await User.findByPk(authorId, {
            attributes: ['id', 'display_name']
        });

        const notifications = await Promise.all(
            users
                .filter(user => user.id !== authorId) // No notificar al autor
                .map(user => Notification.create({
                    user_id: user.id,
                    type: 'mention',
                    title: 'Te mencionaron en un comentario',
                    description: `${author?.display_name || 'Alguien'} te mencionó en la tarea "${task.title}"`,
                    related_entity_type: 'task',
                    related_entity_id: task.id,
                    metadata: {
                        task_id: task.id,
                        task_title: task.title,
                        comment_id: comment.id,
                        mentioned_by: authorId
                    }
                }))
        );

        return notifications;
    } catch (error) {
        console.error('Error creando notificaciones de mención:', error);
        return [];
    }
}

/**
 * Crea una notificación de tarea completada
 * @param {Object} task - Objeto de tarea
 * @param {string} completedBy - ID del usuario que completó la tarea
 * @returns {Promise<Object>} - Notificación creada
 */
export async function createTaskCompletedNotification(task, completedBy) {
    if (!task.created_by || task.created_by === completedBy) {
        return null; // No notificar si el creador es quien completó
    }

    try {
        const completer = await User.findByPk(completedBy, {
            attributes: ['id', 'display_name']
        });

        const notification = await Notification.create({
            user_id: task.created_by,
            type: 'task_completed',
            title: 'Tarea completada',
            description: `${completer?.display_name || 'Alguien'} ha completado la tarea "${task.title}"`,
            related_entity_type: 'task',
            related_entity_id: task.id,
            metadata: {
                task_id: task.id,
                task_title: task.title,
                completed_by: completedBy
            }
        });

        return notification;
    } catch (error) {
        console.error('Error creando notificación de tarea completada:', error);
        return null;
    }
}

/**
 * Crea una notificación de tarea actualizada
 * @param {Object} task - Objeto de tarea
 * @param {string} updatedBy - ID del usuario que actualizó
 * @param {Object} changes - Cambios realizados
 * @returns {Promise<Object>} - Notificación creada
 */
export async function createTaskUpdatedNotification(task, updatedBy, changes) {
    // Notificar al asignado si fue otra persona quien actualizó
    const recipientId = task.assigned_to;
    if (!recipientId || recipientId === updatedBy) {
        return null;
    }

    try {
        const updater = await User.findByPk(updatedBy, {
            attributes: ['id', 'display_name']
        });

        const notification = await Notification.create({
            user_id: recipientId,
            type: 'task_updated',
            title: 'Tarea actualizada',
            description: `${updater?.display_name || 'Alguien'} ha actualizado la tarea "${task.title}"`,
            related_entity_type: 'task',
            related_entity_id: task.id,
            metadata: {
                task_id: task.id,
                task_title: task.title,
                updated_by: updatedBy,
                changes
            }
        });

        return notification;
    } catch (error) {
        console.error('Error creando notificación de tarea actualizada:', error);
        return null;
    }
}

/**
 * Crea una notificación de tarea eliminada
 * @param {Object} task - Objeto de tarea eliminada
 * @param {string} deletedBy - ID del usuario que eliminó
 * @returns {Promise<Array<Object>>} - Notificaciones creadas
 */
export async function createTaskDeletedNotification(task, deletedBy) {
    try {
        const deleter = await User.findByPk(deletedBy, {
            attributes: ['id', 'display_name']
        });

        const recipientIds = [task.assigned_to, task.created_by].filter(
            id => id && id !== deletedBy
        );

        if (recipientIds.length === 0) {
            return [];
        }

        const notifications = await Promise.all(
            recipientIds.map(recipientId => Notification.create({
                user_id: recipientId,
                type: 'task_deleted',
                title: 'Tarea eliminada',
                description: `${deleter?.display_name || 'Alguien'} ha eliminado la tarea "${task.title}"`,
                related_entity_type: 'task',
                related_entity_id: task.id,
                metadata: {
                    task_id: task.id,
                    task_title: task.title,
                    deleted_by: deletedBy
                }
            }))
        );

        return notifications;
    } catch (error) {
        console.error('Error creando notificaciones de tarea eliminada:', error);
        return [];
    }
}
