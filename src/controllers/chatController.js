import { Conversation, Message, IntegrationConfig } from '../models/index.js';
import axios from 'axios';
import * as jiraOAuthService from '../services/jiraOAuthService.js';

/**
 * Crea una nueva conversación o retorna una existente
 */
export async function createOrGetConversation(req, res) {
  try {
    const { conversation_id } = req.body;
    const userId = req.appUser?.id || req.user?.id || req.body.user_id;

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
    const userId = req.appUser?.id || req.user?.id || req.query.user_id;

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
    const userId = req.appUser?.id || req.user?.id || req.query.user_id;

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
      order: [['created_at', 'ASC']],
    });

    res.json({ conversation, messages });
  } catch (error) {
    console.error('Error en getConversationMessages:', error);
    res.status(500).json({ error: 'Error al obtener mensajes' });
  }
}

/**
 * Marca una conversación como inactiva (soft delete)
 */
export async function deleteConversation(req, res) {
  try {
    const { conversationId } = req.params;
    const userId = req.appUser?.id || req.user?.id || req.body.user_id;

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
 * Envía un mensaje al asistente y transmite la respuesta vía SSE
 */
export async function sendMessage(req, res) {
  const { conversation_id, message } = req.body;
  const userId = req.appUser?.id || req.user?.id || req.body.user_id;

  if (!userId || !conversation_id || !message) {
    return res.status(400).json({ error: 'Faltan datos requeridos' });
  }

  // Configurar headers para SSE
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Importante para Nginx

  try {
    // 1. Verificar conversación
    const conversation = await Conversation.findOne({
      where: { id: conversation_id, user_id: userId },
    });

    if (!conversation) {
      res.write(`data: ${JSON.stringify({ type: 'error', text: 'Conversación no encontrada' })}\n\n`);
      return res.end();
    }

    // 2. Obtener historial de mensajes previos (limitar a los últimos 20 para optimizar)
    const previousMessages = await Message.findAll({
      where: { conversation_id },
      order: [['created_at', 'DESC']],
      limit: 20,
      attributes: ['role', 'content'],
    });

    // Invertir el orden para que quede cronológico
    const history = previousMessages.reverse().map(msg => ({
      role: msg.role,
      content: msg.content
    }));

    // 3. Guardar el nuevo mensaje del usuario
    await Message.create({
      conversation_id,
      role: 'user',
      content: message,
      created_at: new Date(),
    });

    // 4. Obtener credenciales de Jira si el usuario las tiene conectadas
    const headers = { 'Content-Type': 'application/json' };

    try {
      const jiraIntegration = await IntegrationConfig.findOne({
        where: {
          user_id: userId,
          integration_type: 'jira',
          status: 'active'
        },
        order: [
          ['is_default', 'DESC'],
          ['created_at', 'DESC']
        ]
      });

      if (jiraIntegration) {
        const accessToken = await jiraOAuthService.getValidAccessToken(jiraIntegration);

        headers['X-Jira-Access-Token'] = accessToken;
        headers['X-Jira-Cloud-Id'] = jiraIntegration.config.site_id;

        console.log(`[MCP] Jira conectado para usuario ${userId}: ${jiraIntegration.config.site_name}`);
      } else {
        console.log(`[MCP] Usuario ${userId} sin Jira - tools de Jira no disponibles`);
      }
    } catch (jiraError) {
      console.warn('[MCP] Error obteniendo credenciales de Jira:', jiraError.message);
      // Continuar sin Jira (el MCP usará solo otros tools)
    }

    // 5. Conectar al servicio MCP
    const mcpUrl = process.env.MCP_URL || 'http://localhost:8000/sse';

    const response = await axios({
      method: 'post',
      url: mcpUrl,
      data: {
        prompt: message,
        history: history
      },
      headers: headers,
      responseType: 'stream',
      timeout: 120000 // 2 minutos timeout
    });

    let assistantContent = '';
    let hasError = false;
    const eventLog = [];

    // 5. Procesar el stream del MCP
    response.data.on('data', (chunk) => {
      if (hasError) return;

      const lines = chunk.toString().split('\n');

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const dataStr = line.slice(6).trim();

          if (!dataStr || dataStr === '[DONE]') continue;

          try {
            let data = JSON.parse(dataStr);

            // Normalizar tipo 'final' a 'assistant'
            if (data.type === 'final') {
              data = { ...data, type: 'assistant' };
            }

            // Reenviar al cliente
            res.write(`data: ${JSON.stringify(data)}\n\n`);

            if (data.type === 'event') {
              eventLog.push({
                text: data.text,
                tool: data.tool,
                type: data.type,
                timestamp: new Date().toISOString()
              });
            }

            // Acumular respuesta del asistente
            if (data.type === 'assistant' && data.text) {
              assistantContent += data.text;
            }

            // Detectar errores del MCP
            if (data.type === 'error') {
              hasError = true;
              console.error('Error del MCP:', data.text);
            }

          } catch (e) {
            console.error('Error parseando chunk MCP:', e, 'Data:', dataStr);
          }
        }
      }
    });

    response.data.on('end', async () => {
      try {
        // 6. Guardar respuesta del asistente solo si no hubo errores
        if (assistantContent && !hasError) {
          const metadata = {};

          if (eventLog.length > 0) {
            metadata.events = eventLog;
          }

          await Message.create({
            conversation_id,
            role: 'assistant',
            content: assistantContent.trim(),
            metadata: Object.keys(metadata).length ? metadata : null,
            created_at: new Date(),
          });

          // Actualizar timestamp de la conversación
          await conversation.update({ updated_at: new Date() });
        }

        res.write('data: [DONE]\n\n');
        res.end();
      } catch (saveError) {
        console.error('Error guardando mensaje del asistente:', saveError);
        res.end();
      }
    });

    response.data.on('error', (err) => {
      console.error('Error en stream MCP:', err);
      if (!res.headersSent) {
        res.write(`data: ${JSON.stringify({ type: 'error', text: 'Error de comunicación con el agente' })}\n\n`);
      }
      res.end();
    });

    // Manejar desconexión del cliente
    req.on('close', () => {
      console.log('Cliente desconectado, cerrando stream MCP');
      if (response.data && typeof response.data.destroy === 'function') {
        response.data.destroy();
      }
    });

  } catch (error) {
    console.error('Error en sendMessage:', error);

    // Verificar si ya se enviaron headers
    if (!res.headersSent) {
      res.status(500).json({ error: 'Error interno del servidor' });
    } else {
      res.write(`data: ${JSON.stringify({ type: 'error', text: error.message || 'Error interno del servidor' })}\n\n`);
      res.end();
    }
  }
}