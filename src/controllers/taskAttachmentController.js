import { Task, TaskAttachment, User } from '../models/index.js';
import { uploadFile, deleteFile, getSignedUrl } from '../services/storageService.js';
import { logAttachmentUploaded, logAttachmentDeleted } from '../services/auditService.js';

/**
 * GET /api/tasks/:taskId/attachments
 * Lista todos los archivos adjuntos de una tarea
 */
export async function listAttachments(req, res) {
    try {
        const { taskId } = req.params;

        // Verificar que la tarea existe
        const task = await Task.findByPk(taskId);
        if (!task) {
            return res.status(404).json({
                message: 'Tarea no encontrada',
                error: 'TASK_NOT_FOUND'
            });
        }

        const attachments = await TaskAttachment.findAll({
            where: { task_id: taskId },
            include: [{
                model: User,
                as: 'uploader',
                attributes: ['id', 'display_name']
            }],
            order: [['uploaded_at', 'DESC']]
        });

        res.json({ attachments });
    } catch (error) {
        console.error('Error listando archivos adjuntos:', error);
        res.status(500).json({
            message: 'Error al obtener archivos adjuntos',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * POST /api/tasks/:taskId/attachments
 * Sube un archivo adjunto a una tarea
 */
export async function uploadAttachment(req, res) {
    try {
        const { taskId } = req.params;
        const userId = req.appUser.id;
        const file = req.file;

        if (!file) {
            return res.status(400).json({
                message: 'No se proporcionó ningún archivo',
                error: 'NO_FILE_PROVIDED'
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

        // Subir archivo a Supabase Storage
        const { path: storagePath, publicUrl } = await uploadFile(file, `tasks/${taskId}`);

        // Guardar metadata en la base de datos
        const attachment = await TaskAttachment.create({
            task_id: taskId,
            filename: storagePath.split('/').pop(),
            original_name: file.originalname,
            mime_type: file.mimetype,
            size_bytes: file.size,
            storage_path: storagePath,
            uploaded_by: userId
        });

        // Log de auditoría
        await logAttachmentUploaded(attachment, task, userId, req);

        // Obtener attachment con uploader
        const uploadedAttachment = await TaskAttachment.findByPk(attachment.id, {
            include: [{
                model: User,
                as: 'uploader',
                attributes: ['id', 'display_name']
            }]
        });

        res.status(201).json({
            ...uploadedAttachment.toJSON(),
            url: publicUrl
        });
    } catch (error) {
        console.error('Error subiendo archivo:', error);
        res.status(500).json({
            message: 'Error al subir archivo',
            error: 'UPLOAD_ERROR',
            details: error.message
        });
    }
}

/**
 * DELETE /api/tasks/:taskId/attachments/:attachmentId
 * Elimina un archivo adjunto
 */
export async function deleteAttachment(req, res) {
    try {
        const { taskId, attachmentId } = req.params;
        const userId = req.appUser.id;
        const userRole = req.appUser.role;

        const attachment = await TaskAttachment.findByPk(attachmentId);

        if (!attachment) {
            return res.status(404).json({
                message: 'Archivo adjunto no encontrado',
                error: 'ATTACHMENT_NOT_FOUND'
            });
        }

        // Verificar que el attachment pertenece a la tarea
        if (attachment.task_id !== taskId) {
            return res.status(400).json({
                message: 'El archivo no pertenece a esta tarea',
                error: 'INVALID_ATTACHMENT'
            });
        }

        // Verificar permisos: solo el uploader o admin pueden eliminar
        if (attachment.uploaded_by !== userId && userRole !== 'admin') {
            return res.status(403).json({
                message: 'No tienes permiso para eliminar este archivo',
                error: 'FORBIDDEN'
            });
        }

        // Obtener tarea para auditoría
        const task = await Task.findByPk(taskId);

        // Log de auditoría ANTES de eliminar
        await logAttachmentDeleted(attachment, task, userId, req);

        // Eliminar de Supabase Storage
        try {
            await deleteFile(attachment.storage_path);
        } catch (storageError) {
            console.error('Error eliminando archivo de storage (continuando):', storageError);
            // Continuar aunque falle el borrado del storage
        }

        // Eliminar de BD
        await attachment.destroy();

        res.json({
            message: 'Archivo eliminado exitosamente'
        });
    } catch (error) {
        console.error('Error eliminando archivo:', error);
        res.status(500).json({
            message: 'Error al eliminar archivo',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.message
        });
    }
}

/**
 * GET /api/attachments/:id/download
 * Genera URL firmada para descargar un archivo
 */
export async function downloadAttachment(req, res) {
    try {
        const { id } = req.params;

        const attachment = await TaskAttachment.findByPk(id);

        if (!attachment) {
            return res.status(404).json({
                message: 'Archivo no encontrado',
                error: 'ATTACHMENT_NOT_FOUND'
            });
        }

        // Generar URL firmada (válida por 1 hora)
        const signedUrl = await getSignedUrl(attachment.storage_path, 3600);

        res.json({
            url: signedUrl,
            filename: attachment.original_name,
            mime_type: attachment.mime_type,
            size_bytes: attachment.size_bytes
        });
    } catch (error) {
        console.error('Error generando URL de descarga:', error);
        res.status(500).json({
            message: 'Error al generar URL de descarga',
            error: 'DOWNLOAD_ERROR',
            details: error.message
        });
    }
}
