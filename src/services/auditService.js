import { AuditLog } from '../models/index.js';

/**
 * Crea un log de auditoría
 * @param {Object} params - Parámetros del log
 * @param {string} params.userId - ID del usuario que realiza la acción
 * @param {string} params.action - Tipo de acción (ej: 'task_created')
 * @param {string} params.entityType - Tipo de entidad (ej: 'task')
 * @param {string} params.entityId - ID de la entidad
 * @param {string} params.entityTitle - Título de la entidad (para búsqueda)
 * @param {Object} params.oldValues - Valores anteriores (para updates/deletes)
 * @param {Object} params.newValues - Valores nuevos (para creates/updates)
 * @param {Object} req - Objeto request de Express (opcional, para IP y user agent)
 * @returns {Promise<Object>} - Log de auditoría creado
 */
export async function createAuditLog({ userId, action, entityType, entityId, entityTitle, oldValues, newValues }, req = null) {
    try {
        const auditLog = await AuditLog.create({
            user_id: userId,
            action,
            entity_type: entityType,
            entity_id: entityId,
            entity_title: entityTitle,
            old_values: oldValues || null,
            new_values: newValues || null,
            ip_address: req?.ip || req?.connection?.remoteAddress || null,
            user_agent: req?.headers?.['user-agent'] || null
        });

        return auditLog;
    } catch (error) {
        console.error('Error creando log de auditoría:', error);
        // No lanzar error para no interrumpir el flujo principal
        return null;
    }
}

/**
 * Log de creación de tarea
 * @param {Object} task - Tarea creada
 * @param {string} userId - ID del usuario que creó la tarea
 * @param {Object} req - Request de Express
 * @returns {Promise<Object>}
 */
export async function logTaskCreated(task, userId, req) {
    return createAuditLog({
        userId,
        action: 'task_created',
        entityType: 'task',
        entityId: task.id,
        entityTitle: task.title,
        newValues: {
            title: task.title,
            description: task.description,
            status: task.status,
            priority: task.priority,
            assigned_to: task.assigned_to,
            team_id: task.team_id,
            due_date: task.due_date
        }
    }, req);
}

/**
 * Log de actualización de tarea
 * @param {Object} oldTask - Tarea antes de actualizar
 * @param {Object} newTask - Tarea después de actualizar
 * @param {string} userId - ID del usuario que actualizó
 * @param {Object} req - Request de Express
 * @returns {Promise<Object>}
 */
export async function logTaskUpdated(oldTask, newTask, userId, req) {
    return createAuditLog({
        userId,
        action: 'task_updated',
        entityType: 'task',
        entityId: newTask.id,
        entityTitle: newTask.title,
        oldValues: {
            title: oldTask.title,
            description: oldTask.description,
            status: oldTask.status,
            priority: oldTask.priority,
            assigned_to: oldTask.assigned_to,
            team_id: oldTask.team_id,
            due_date: oldTask.due_date
        },
        newValues: {
            title: newTask.title,
            description: newTask.description,
            status: newTask.status,
            priority: newTask.priority,
            assigned_to: newTask.assigned_to,
            team_id: newTask.team_id,
            due_date: newTask.due_date
        }
    }, req);
}

/**
 * Log de eliminación de tarea
 * @param {Object} task - Tarea eliminada
 * @param {string} userId - ID del usuario que eliminó
 * @param {Object} req - Request de Express
 * @returns {Promise<Object>}
 */
export async function logTaskDeleted(task, userId, req) {
    return createAuditLog({
        userId,
        action: 'task_deleted',
        entityType: 'task',
        entityId: task.id,
        entityTitle: task.title,
        oldValues: {
            title: task.title,
            description: task.description,
            status: task.status,
            priority: task.priority,
            assigned_to: task.assigned_to,
            team_id: task.team_id,
            due_date: task.due_date
        }
    }, req);
}

/**
 * Log de asignación de tarea
 * @param {Object} task - Tarea asignada
 * @param {string} oldAssigneeId - ID del asignado anterior (puede ser null)
 * @param {string} newAssigneeId - ID del nuevo asignado
 * @param {string} userId - ID del usuario que asignó
 * @param {Object} req - Request de Express
 * @returns {Promise<Object>}
 */
export async function logTaskAssigned(task, oldAssigneeId, newAssigneeId, userId, req) {
    return createAuditLog({
        userId,
        action: 'task_assigned',
        entityType: 'task',
        entityId: task.id,
        entityTitle: task.title,
        oldValues: { assigned_to: oldAssigneeId },
        newValues: { assigned_to: newAssigneeId }
    }, req);
}

/**
 * Log de creación de comentario
 * @param {Object} comment - Comentario creado
 * @param {Object} task - Tarea a la que pertenece
 * @param {string} userId - ID del autor del comentario
 * @param {Object} req - Request de Express
 * @returns {Promise<Object>}
 */
export async function logCommentCreated(comment, task, userId, req) {
    return createAuditLog({
        userId,
        action: 'comment_created',
        entityType: 'comment',
        entityId: comment.id,
        entityTitle: `Comentario en: ${task.title}`,
        newValues: {
            content: comment.content,
            task_id: task.id,
            task_title: task.title
        }
    }, req);
}

/**
 * Log de eliminación de comentario
 * @param {Object} comment - Comentario eliminado
 * @param {Object} task - Tarea a la que pertenece
 * @param {string} userId - ID del usuario que eliminó
 * @param {Object} req - Request de Express
 * @returns {Promise<Object>}
 */
export async function logCommentDeleted(comment, task, userId, req) {
    return createAuditLog({
        userId,
        action: 'comment_deleted',
        entityType: 'comment',
        entityId: comment.id,
        entityTitle: `Comentario en: ${task.title}`,
        oldValues: {
            content: comment.content,
            task_id: task.id,
            task_title: task.title
        }
    }, req);
}

/**
 * Log de subida de archivo
 * @param {Object} attachment - Archivo subido
 * @param {Object} task - Tarea a la que pertenece
 * @param {string} userId - ID del usuario que subió
 * @param {Object} req - Request de Express
 * @returns {Promise<Object>}
 */
export async function logAttachmentUploaded(attachment, task, userId, req) {
    return createAuditLog({
        userId,
        action: 'attachment_uploaded',
        entityType: 'attachment',
        entityId: attachment.id,
        entityTitle: `Archivo en: ${task.title}`,
        newValues: {
            filename: attachment.filename,
            original_name: attachment.original_name,
            mime_type: attachment.mime_type,
            size_bytes: attachment.size_bytes,
            task_id: task.id,
            task_title: task.title
        }
    }, req);
}

/**
 * Log de eliminación de archivo
 * @param {Object} attachment - Archivo eliminado
 * @param {Object} task - Tarea a la que pertenece
 * @param {string} userId - ID del usuario que eliminó
 * @param {Object} req - Request de Express
 * @returns {Promise<Object>}
 */
export async function logAttachmentDeleted(attachment, task, userId, req) {
    return createAuditLog({
        userId,
        action: 'attachment_deleted',
        entityType: 'attachment',
        entityId: attachment.id,
        entityTitle: `Archivo en: ${task.title}`,
        oldValues: {
            filename: attachment.filename,
            original_name: attachment.original_name,
            mime_type: attachment.mime_type,
            size_bytes: attachment.size_bytes,
            task_id: task.id,
            task_title: task.title
        }
    }, req);
}

/**
 * Busca en audit logs si una tarea fue eliminada
 * @param {string} taskId - ID de la tarea
 * @returns {Promise<Object|null>} - Log de eliminación o null
 */
export async function findTaskDeletionLog(taskId) {
    try {
        const deletionLog = await AuditLog.findOne({
            where: {
                entity_id: taskId,
                entity_type: 'task',
                action: 'task_deleted'
            },
            order: [['created_at', 'DESC']]
        });

        return deletionLog;
    } catch (error) {
        console.error('Error buscando log de eliminación:', error);
        return null;
    }
}
