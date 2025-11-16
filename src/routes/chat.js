import express from 'express';
import {
    createOrGetConversation,
    getUserConversations,
    getConversationMessages,
    createMessage,
    recordToolUsage,
    updateConversationTitle,
    deleteConversation,
    getChatStats,
} from '../controllers/chatController.js';
import { requireAuth } from '../middlewares/auth.js';

const router = express.Router();

// Rutas públicas (para el MCP server)
router.post('/message', createMessage);
router.post('/tool-usage', recordToolUsage);

// Rutas protegidas (requieren autenticación)
router.post('/conversations', requireAuth, createOrGetConversation);
router.get('/conversations', requireAuth, getUserConversations);
router.get('/conversations/:conversationId/messages', requireAuth, getConversationMessages);
router.patch('/conversations/:conversationId/title', requireAuth, updateConversationTitle);
router.delete('/conversations/:conversationId', requireAuth, deleteConversation);
router.get('/stats', requireAuth, getChatStats);

export default router;

