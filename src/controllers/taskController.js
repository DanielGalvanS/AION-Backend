import { Task, User, Team, TaskComment, TaskAttachment } from '../models/index.js';
import { Op } from 'sequelize';
import { createTaskAssignedNotification, createTaskCompletedNotification, createTaskUpdatedNotification, createTaskDeletedNotification } from '../services/notificationService.js';
import { logTaskCreated, logTaskUpdated, logTaskDeleted, logTaskAssigned, findTaskDeletionLog } from '../services/auditService.js';

/**
 * GET /api/tasks
 * Lista todas las tareas con filtros y paginación
 */
export async function listTasks(req, res) {
    try {
        const {
            page = 1,
            limit = 20,
            status,
            priority,
            assigned_to,
            team_id,
            search
        } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);
        const where = {};

        // Filtros
        if (status) where.status = status;
        if (priority) where.priority = priority;
        if (assigned_to) where.assigned_to = assigned_to;
        if (team_id) where.team_id = parseInt(team_id);
        if (search) {
            where[Op.or] = [
                { title: { [Op.iLike]: `%${search}%` } },
                { description: { [Op.iLike]: `%${search}%` } }
            ];
        }

        const { rows: tasks, count } = await Task.findAndCountAll({
            where,
            include: [
                {
                    model: User,
                    as: 'assignee',
                    attributes: ['id', 'display_name', 'avatar_url']
                },
                {
                    model: User,
                    as: 'creator',
                    attributes: ['id', 'display_name', 'avatar_url']
                },
                {
                    model: Team,
                    as: 'team',
                    attributes: ['id', 'name']
                },
                {
                    model: TaskComment,
                    as: 'comments',
                    attributes: []
                },
                {
                    model: TaskAttachment,
                    as: 'attachments',
                    attributes: []
                }
            ],
            attributes: {
                include: [
                    [Task.sequelize.fn('COUNT', Task.sequelize.fn('DISTINCT', Task.sequelize.col('comments.id'))), 'comments_count'],
                    [Task.sequelize.fn('COUNT', Task.sequelize.fn('DISTINCT', Task.sequelize.col('attachments.id'))), 'attachments_count']
                ]
            },
            group: ['tasks.id', 'assignee.id', 'creator.id', 'team.id'],
            limit: parseInt(limit),
            offset,
            order: [['created_at', 'DESC']],
            subQuery: false
        });

        res.json({
            tasks,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: count.length,
                pages: Math.ceil(count.length / parseInt(limit))
            }
        });
    } catch (error) {
        console.error('Error listando tareas:', error);
        res.status(500).json({
            message: 'Error al obtener tareas',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * GET /api/tasks/:id
 * Obtiene una tarea específica con todos sus detalles
 */
export async function getTask(req, res) {
    try {
        const { id } = req.params;

        const task = await Task.findByPk(id, {
            include: [
                {
                    model: User,
                    as: 'assignee',
                    attributes: ['id', 'display_name', 'avatar_url']
                },
                {
                    model: User,
                    as: 'creator',
                    attributes: ['id', 'display_name', 'avatar_url']
                },
                {
                    model: Team,
                    as: 'team',
                    attributes: ['id', 'name', 'description']
                },
                {
                    model: TaskComment,
                    as: 'comments',
                    include: [{
                        model: User,
                        as: 'author',
                        attributes: ['id', 'display_name', 'avatar_url']
                    }],
                    order: [['created_at', 'ASC']]
                },
                {
                    model: TaskAttachment,
                    as: 'attachments',
                    include: [{
                        model: User,
                        as: 'uploader',
                        attributes: ['id', 'display_name']
                    }]
                }
            ]
        });

        if (!task) {
            // Verificar si la tarea fue eliminada
            const deletionLog = await findTaskDeletionLog(id);
            if (deletionLog) {
                return res.status(404).json({
                    message: 'Esta tarea ha sido eliminada',
                    error: 'TASK_DELETED',
                    deleted_at: deletionLog.created_at,
                    deleted_by: deletionLog.user_id,
                    task_info: deletionLog.old_values
                });
            }

            return res.status(404).json({
                message: 'Tarea no encontrada',
                error: 'TASK_NOT_FOUND'
            });
        }

        res.json(task);
    } catch (error) {
        console.error('Error obteniendo tarea:', error);
        res.status(500).json({
            message: 'Error al obtener tarea',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * POST /api/tasks
 * Crea una nueva tarea
 */
export async function createTask(req, res) {
    try {
        const { title, description, status, priority, assigned_to, team_id, due_date } = req.body;
        const userId = req.appUser.id;

        // Validaciones
        if (!title) {
            return res.status(400).json({
                message: 'El título es requerido',
                error: 'VALIDATION_ERROR'
            });
        }

        // Validar status si se proporciona
        const validStatuses = ['pending', 'in_progress', 'completed', 'cancelled'];
        if (status && !validStatuses.includes(status)) {
            return res.status(400).json({
                message: `Status inválido. Debe ser uno de: ${validStatuses.join(', ')}`,
                error: 'INVALID_STATUS'
            });
        }

        // Validar priority si se proporciona
        const validPriorities = ['low', 'medium', 'high', 'urgent'];
        if (priority && !validPriorities.includes(priority)) {
            return res.status(400).json({
                message: `Prioridad inválida. Debe ser una de: ${validPriorities.join(', ')}`,
                error: 'INVALID_PRIORITY'
            });
        }

        // Crear tarea
        const task = await Task.create({
            title,
            description,
            status: status || 'pending',
            priority: priority || 'medium',
            assigned_to,
            team_id,
            due_date,
            created_by: userId
        });

        // Log de auditoría
        await logTaskCreated(task, userId, req);

        // Crear notificación si se asignó a alguien
        if (assigned_to && assigned_to !== userId) {
            await createTaskAssignedNotification(task, assigned_to);
        }

        // Obtener tarea con relaciones
        const createdTask = await Task.findByPk(task.id, {
            include: [
                {
                    model: User,
                    as: 'assignee',
                    attributes: ['id', 'display_name', 'avatar_url']
                },
                {
                    model: User,
                    as: 'creator',
                    attributes: ['id', 'display_name', 'avatar_url']
                },
                {
                    model: Team,
                    as: 'team',
                    attributes: ['id', 'name']
                }
            ]
        });

        res.status(201).json(createdTask);
    } catch (error) {
        console.error('Error creando tarea:', error);
        res.status(500).json({
            message: 'Error al crear tarea',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * PUT /api/tasks/:id
 * Actualiza una tarea existente
 */
export async function updateTask(req, res) {
    try {
        const { id } = req.params;
        const { title, description, status, priority, assigned_to, team_id, due_date } = req.body;
        const userId = req.appUser.id;

        const task = await Task.findByPk(id);

        if (!task) {
            return res.status(404).json({
                message: 'Tarea no encontrada',
                error: 'TASK_NOT_FOUND'
            });
        }

        // Guardar valores antiguos para auditoría
        const oldTask = { ...task.dataValues };

        // Validar status si se proporciona
        const validStatuses = ['pending', 'in_progress', 'completed', 'cancelled'];
        if (status && !validStatuses.includes(status)) {
            return res.status(400).json({
                message: `Status inválido. Debe ser uno de: ${validStatuses.join(', ')}`,
                error: 'INVALID_STATUS'
            });
        }

        // Validar priority si se proporciona
        const validPriorities = ['low', 'medium', 'high', 'urgent'];
        if (priority && !validPriorities.includes(priority)) {
            return res.status(400).json({
                message: `Prioridad inválida. Debe ser una de: ${validPriorities.join(', ')}`,
                error: 'INVALID_PRIORITY'
            });
        }

        // Actualizar campos
        if (title !== undefined) task.title = title;
        if (description !== undefined) task.description = description;
        if (status !== undefined) task.status = status;
        if (priority !== undefined) task.priority = priority;
        if (assigned_to !== undefined) task.assigned_to = assigned_to;
        if (team_id !== undefined) task.team_id = team_id;
        if (due_date !== undefined) task.due_date = due_date;

        await task.save();

        // Log de auditoría
        await logTaskUpdated(oldTask, task, userId, req);

        // Notificaciones
        // Si cambió el assignee
        if (assigned_to !== undefined && assigned_to !== oldTask.assigned_to) {
            if (assigned_to && assigned_to !== userId) {
                await createTaskAssignedNotification(task, assigned_to);
            }
            await logTaskAssigned(task, oldTask.assigned_to, assigned_to, userId, req);
        }

        // Si cambió a completado
        if (status === 'completed' && oldTask.status !== 'completed') {
            await createTaskCompletedNotification(task, userId);
        }

        // Notificación de actualización general (si no fue asignación o completado)
        if (assigned_to === oldTask.assigned_to && status !== 'completed') {
            const changes = {};
            if (title !== oldTask.title) changes.title = { old: oldTask.title, new: title };
            if (status !== oldTask.status) changes.status = { old: oldTask.status, new: status };
            if (priority !== oldTask.priority) changes.priority = { old: oldTask.priority, new: priority };

            if (Object.keys(changes).length > 0) {
                await createTaskUpdatedNotification(task, userId, changes);
            }
        }

        // Obtener tarea actualizada con relaciones
        const updatedTask = await Task.findByPk(task.id, {
            include: [
                {
                    model: User,
                    as: 'assignee',
                    attributes: ['id', 'display_name', 'avatar_url']
                },
                {
                    model: User,
                    as: 'creator',
                    attributes: ['id', 'display_name', 'avatar_url']
                },
                {
                    model: Team,
                    as: 'team',
                    attributes: ['id', 'name']
                }
            ]
        });

        res.json(updatedTask);
    } catch (error) {
        console.error('Error actualizando tarea:', error);
        res.status(500).json({
            message: 'Error al actualizar tarea',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * DELETE /api/tasks/:id
 * Elimina una tarea (HARD DELETE)
 */
export async function deleteTask(req, res) {
    try {
        const { id } = req.params;
        const userId = req.appUser.id;

        const task = await Task.findByPk(id);

        if (!task) {
            return res.status(404).json({
                message: 'Tarea no encontrada',
                error: 'TASK_NOT_FOUND'
            });
        }

        // Guardar info para notificaciones y auditoría antes de eliminar
        const taskInfo = { ...task.dataValues };

        // Log de auditoría ANTES de eliminar
        await logTaskDeleted(task, userId, req);

        // Crear notificaciones de eliminación
        await createTaskDeletedNotification(taskInfo, userId);

        // HARD DELETE
        await task.destroy();

        res.json({
            message: 'Tarea eliminada exitosamente',
            deleted_task: {
                id: taskInfo.id,
                title: taskInfo.title
            }
        });
    } catch (error) {
        console.error('Error eliminando tarea:', error);
        res.status(500).json({
            message: 'Error al eliminar tarea',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}


/**
 * GET /api/tasks/check-log/:logId
 * Verifica si existe una tarea para un log específico
 */
export async function checkTaskForLog(req, res) {
    try {
        const { logId } = req.params;

        // Buscar tarea con este log_id en metadata
        const task = await Task.findOne({
            where: Task.sequelize.literal(`metadata->>'log_id' = '${logId}'`)
        });

        if (task) {
            res.json({
                exists: true,
                task: {
                    id: task.id,
                    title: task.title,
                    status: task.status,
                    priority: task.priority,
                    created_at: task.created_at
                }
            });
        } else {
            res.json({
                exists: false,
                task: null
            });
        }
    } catch (error) {
        console.error('Error verificando tarea por log:', error);
        res.status(500).json({
            message: 'Error al verificar tarea',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * GET /api/tasks/stats/auto-generated
 * Obtiene estadísticas de tareas auto-generadas
 */
export async function getAutoGeneratedStats(req, res) {
    try {
        const autoGeneratedTasks = await Task.findAll({
            where: Task.sequelize.literal(`metadata->>'auto_generated' = 'true'`)
        });

        const stats = {
            total: autoGeneratedTasks.length,
            by_status: {
                pending: autoGeneratedTasks.filter(t => t.status === 'pending').length,
                in_progress: autoGeneratedTasks.filter(t => t.status === 'in_progress').length,
                completed: autoGeneratedTasks.filter(t => t.status === 'completed').length,
                cancelled: autoGeneratedTasks.filter(t => t.status === 'cancelled').length
            },
            by_priority: {
                low: autoGeneratedTasks.filter(t => t.priority === 'low').length,
                medium: autoGeneratedTasks.filter(t => t.priority === 'medium').length,
                high: autoGeneratedTasks.filter(t => t.priority === 'high').length,
                urgent: autoGeneratedTasks.filter(t => t.priority === 'urgent').length
            }
        };

        res.json(stats);
    } catch (error) {
        console.error('Error obteniendo estadísticas:', error);
        res.status(500).json({
            message: 'Error al obtener estadísticas',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}