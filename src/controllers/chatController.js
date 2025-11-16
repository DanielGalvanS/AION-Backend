import { Conversation, Message, McpToolUsage, User } from '../models/index.js';
import { Op } from 'sequelize';

/**
 * Crea una nueva conversación o retorna una existente
 */
export async function createOrGetConversation(req, res) {
    try {
        const { conversation_id } = req.body;
        const userId = req.appUser?.id || req.body.user_id;

        if (!userId) {
            return res.status(400).json({ error: 'user_id es requerido' });
        }

        // Si se proporciona conversation_id, verificar que existe y pertenece al usuario
        if (conversation_id) {
            const conversation = await Conversation.findOne({
                where: { id: conversation_id, user_id: userId },
            });

            if (!conversation) {
                return res.status(404).json({ error: 'Conversación no encontrada' });
            }

            return res.json({ conversation });
        }

        // Crear nueva conversación
        const newConversation = await Conversation.create({
            user_id: userId,
            active: true,
        });

        res.status(201).json({ conversation: newConversation });
    } catch (error) {
        console.error('Error en createOrGetConversation:', error);
        res.status(500).json({ error: 'Error al crear/obtener conversación' });
    }
}

/**
 * Obtiene todas las conversaciones de un usuario
 */
export async function getUserConversations(req, res) {
    try {
        const userId = req.appUser?.id || req.query.user_id;

        if (!userId) {
            return res.status(400).json({ error: 'user_id es requerido' });
        }

        const conversations = await Conversation.findAll({
            where: { user_id: userId, active: true },
            include: [
                {
                    model: Message,
                    as: 'messages',
                    attributes: ['id', 'role', 'content', 'created_at'],
                    limit: 1,
                    order: [['created_at', 'ASC']],
                },
            ],
            order: [['updated_at', 'DESC']],
        });

        res.json({ conversations });
    } catch (error) {
        console.error('Error en getUserConversations:', error);
        res.status(500).json({ error: 'Error al obtener conversaciones' });
    }
}

/**
 * Obtiene los mensajes de una conversación
 */
export async function getConversationMessages(req, res) {
    try {
        const { conversationId } = req.params;
        const userId = req.appUser?.id || req.query.user_id;

        if (!userId) {
            return res.status(400).json({ error: 'user_id es requerido' });
        }

        // Verificar que la conversación pertenece al usuario
        const conversation = await Conversation.findOne({
            where: { id: conversationId, user_id: userId },
        });

        if (!conversation) {
            return res.status(404).json({ error: 'Conversación no encontrada' });
        }

        const messages = await Message.findAll({
            where: { conversation_id: conversationId },
            include: [
                {
                    model: McpToolUsage,
                    as: 'toolUsages',
                    required: false,
                },
            ],
            order: [['created_at', 'ASC']],
        });

        res.json({ conversation, messages });
    } catch (error) {
        console.error('Error en getConversationMessages:', error);
        res.status(500).json({ error: 'Error al obtener mensajes' });
    }
}

/**
 * Crea un nuevo mensaje en una conversación
 * Este endpoint es llamado por el MCP server
 */
export async function createMessage(req, res) {
    try {
        const { conversation_id, user_id, message, role = 'user' } = req.body;

        if (!user_id || !message) {
            return res.status(400).json({ error: 'user_id y message son requeridos' });
        }

        let conversationId = conversation_id;

        // Si no hay conversación, crear una nueva
        if (!conversationId) {
            const newConversation = await Conversation.create({
                user_id,
                active: true,
            });
            conversationId = newConversation.id;
        } else {
            // Verificar que la conversación existe y pertenece al usuario
            const conversation = await Conversation.findOne({
                where: { id: conversationId, user_id },
            });

            if (!conversation) {
                return res.status(404).json({ error: 'Conversación no encontrada' });
            }

            // Actualizar timestamp de la conversación
            await conversation.update({ updated_at: new Date() });
        }

        // Crear el mensaje
        const newMessage = await Message.create({
            conversation_id: conversationId,
            role,
            content: message,
        });

        // Si es el primer mensaje y no hay título, generar uno
        const messageCount = await Message.count({
            where: { conversation_id: conversationId },
        });

        if (messageCount === 1) {
            const title = message.substring(0, 100); // Primeros 100 caracteres
            await Conversation.update(
                { title },
                { where: { id: conversationId } }
            );
        }

        res.status(201).json({
            message: newMessage,
            conversation_id: conversationId,
        });
    } catch (error) {
        console.error('Error en createMessage:', error);
        res.status(500).json({ error: 'Error al crear mensaje' });
    }
}

/**
 * Registra el uso de una herramienta MCP
 */
export async function recordToolUsage(req, res) {
    try {
        const {
            message_id,
            tool_name,
            tool_arguments,
            tool_result,
            execution_time_ms,
            success = true,
            error_message,
        } = req.body;

        if (!message_id || !tool_name) {
            return res.status(400).json({ error: 'message_id y tool_name son requeridos' });
        }

        // Verificar que el mensaje existe
        const message = await Message.findByPk(message_id);
        if (!message) {
            return res.status(404).json({ error: 'Mensaje no encontrado' });
        }

        const toolUsage = await McpToolUsage.create({
            message_id,
            tool_name,
            tool_arguments,
            tool_result,
            execution_time_ms,
            success,
            error_message,
        });

        res.status(201).json({ toolUsage });
    } catch (error) {
        console.error('Error en recordToolUsage:', error);
        res.status(500).json({ error: 'Error al registrar uso de herramienta' });
    }
}

/**
 * Actualiza el título de una conversación
 */
export async function updateConversationTitle(req, res) {
    try {
        const { conversationId } = req.params;
        const { title } = req.body;
        const userId = req.appUser?.id || req.body.user_id;

        if (!userId || !title) {
            return res.status(400).json({ error: 'user_id y title son requeridos' });
        }

        const conversation = await Conversation.findOne({
            where: { id: conversationId, user_id: userId },
        });

        if (!conversation) {
            return res.status(404).json({ error: 'Conversación no encontrada' });
        }

        await conversation.update({ title });

        res.json({ conversation });
    } catch (error) {
        console.error('Error en updateConversationTitle:', error);
        res.status(500).json({ error: 'Error al actualizar título' });
    }
}

/**
 * Marca una conversación como inactiva (soft delete)
 */
export async function deleteConversation(req, res) {
    try {
        const { conversationId } = req.params;
        const userId = req.appUser?.id || req.body.user_id;

        if (!userId) {
            return res.status(400).json({ error: 'user_id es requerido' });
        }

        const conversation = await Conversation.findOne({
            where: { id: conversationId, user_id: userId },
        });

        if (!conversation) {
            return res.status(404).json({ error: 'Conversación no encontrada' });
        }

        await conversation.update({ active: false });

        res.json({ message: 'Conversación eliminada correctamente' });
    } catch (error) {
        console.error('Error en deleteConversation:', error);
        res.status(500).json({ error: 'Error al eliminar conversación' });
    }
}

/**
 * Obtiene estadísticas de uso del chat
 */
export async function getChatStats(req, res) {
    try {
        const userId = req.appUser?.id || req.query.user_id;

        if (!userId) {
            return res.status(400).json({ error: 'user_id es requerido' });
        }

        const totalConversations = await Conversation.count({
            where: { user_id: userId, active: true },
        });

        const totalMessages = await Message.count({
            include: [{
                model: Conversation,
                as: 'conversation',
                where: { user_id: userId },
                attributes: [],
            }],
        });

        const totalToolUsages = await McpToolUsage.count({
            include: [{
                model: Message,
                as: 'message',
                required: true,
                include: [{
                    model: Conversation,
                    as: 'conversation',
                    where: { user_id: userId },
                    attributes: [],
                }],
            }],
        });

        const mostUsedTools = await McpToolUsage.findAll({
            attributes: [
                'tool_name',
                [Message.sequelize.fn('COUNT', Message.sequelize.col('tool_name')), 'usage_count'],
            ],
            include: [{
                model: Message,
                as: 'message',
                required: true,
                include: [{
                    model: Conversation,
                    as: 'conversation',
                    where: { user_id: userId },
                    attributes: [],
                }],
            }],
            group: ['tool_name'],
            order: [[Message.sequelize.fn('COUNT', Message.sequelize.col('tool_name')), 'DESC']],
            limit: 5,
        });

        res.json({
            totalConversations,
            totalMessages,
            totalToolUsages,
            mostUsedTools,
        });
    } catch (error) {
        console.error('Error en getChatStats:', error);
        res.status(500).json({ error: 'Error al obtener estadísticas' });
    }
}

