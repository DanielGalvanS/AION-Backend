import { Task, TaskComment, User } from '../models/index.js';
import { createMentionNotifications } from '../services/notificationService.js';
import { logCommentCreated, logCommentDeleted } from '../services/auditService.js';

/**
 * GET /api/tasks/:taskId/comments
 * Lista todos los comentarios de una tarea
 */
export async function listComments(req, res) {
    try {
        const { taskId } = req.params;

        // Validar formato UUID
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(taskId)) {
            return res.status(400).json({
                message: 'ID de tarea inválido. Debe ser un UUID.',
                error: 'INVALID_TASK_ID',
                details: `Recibido: "${taskId}". Esperado: UUID formato "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"`
            });
        }

        // Verificar que la tarea existe
        const task = await Task.findByPk(taskId);
        if (!task) {
            return res.status(404).json({
                message: 'Tarea no encontrada',
                error: 'TASK_NOT_FOUND'
            });
        }

        const comments = await TaskComment.findAll({
            where: { task_id: taskId },
            include: [{
                model: User,
                as: 'author',
                attributes: ['id', 'display_name', 'avatar_url']
            }],
            order: [['created_at', 'ASC']]
        });

        res.json({ comments });
    } catch (error) {
        console.error('Error listando comentarios:', error);
        res.status(500).json({
            message: 'Error al obtener comentarios',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * POST /api/tasks/:taskId/comments
 * Crea un nuevo comentario en una tarea
 */
export async function createComment(req, res) {
    try {
        const { taskId } = req.params;
        const { content } = req.body;
        const userId = req.appUser.id;

        // Validar formato UUID
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(taskId)) {
            return res.status(400).json({
                message: 'ID de tarea inválido. Debe ser un UUID.',
                error: 'INVALID_TASK_ID'
            });
        }

        // Validaciones
        if (!content || content.trim().length === 0) {
            return res.status(400).json({
                message: 'El contenido del comentario es requerido',
                error: 'VALIDATION_ERROR'
            });
        }

        // Verificar que la tarea existe
        const task = await Task.findByPk(taskId);
        if (!task) {
            return res.status(404).json({
                message: 'Tarea no encontrada',
                error: 'TASK_NOT_FOUND'
            });
        }

        // Crear comentario
        const comment = await TaskComment.create({
            task_id: taskId,
            author_id: userId,
            content: content.trim()
        });

        // Log de auditoría
        await logCommentCreated(comment, task, userId, req);

        // Detectar menciones y crear notificaciones
        await createMentionNotifications(comment, task, userId);

        // Obtener comentario con autor
        const createdComment = await TaskComment.findByPk(comment.id, {
            include: [{
                model: User,
                as: 'author',
                attributes: ['id', 'display_name', 'avatar_url']
            }]
        });

        res.status(201).json(createdComment);
    } catch (error) {
        console.error('Error creando comentario:', error);
        res.status(500).json({
            message: 'Error al crear comentario',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * DELETE /api/tasks/:taskId/comments/:commentId
 * Elimina un comentario
 */
export async function deleteComment(req, res) {
    try {
        const { taskId, commentId } = req.params;
        const userId = req.appUser.id;
        const userRole = req.appUser.role;

        const comment = await TaskComment.findByPk(commentId);

        if (!comment) {
            return res.status(404).json({
                message: 'Comentario no encontrado',
                error: 'COMMENT_NOT_FOUND'
            });
        }

        // Verificar que el comentario pertenece a la tarea
        if (comment.task_id !== taskId) {
            return res.status(400).json({
                message: 'El comentario no pertenece a esta tarea',
                error: 'INVALID_COMMENT'
            });
        }

        // Verificar permisos: solo el autor o admin pueden eliminar
        if (comment.author_id !== userId && userRole !== 'admin') {
            return res.status(403).json({
                message: 'No tienes permiso para eliminar este comentario',
                error: 'FORBIDDEN'
            });
        }

        // Obtener tarea para auditoría
        const task = await Task.findByPk(taskId);

        // Log de auditoría ANTES de eliminar
        await logCommentDeleted(comment, task, userId, req);

        await comment.destroy();

        res.json({
            message: 'Comentario eliminado exitosamente'
        });
    } catch (error) {
        console.error('Error eliminando comentario:', error);
        res.status(500).json({
            message: 'Error al eliminar comentario',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}
