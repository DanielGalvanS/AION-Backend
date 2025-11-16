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
import { authenticate } from '../middlewares/auth.js';

const router = express.Router();

// Rutas públicas (para el MCP server)
router.post('/message', createMessage);
router.post('/tool-usage', recordToolUsage);

// Rutas protegidas (requieren autenticación)
router.post('/conversations', authenticate, createOrGetConversation);
router.get('/conversations', authenticate, getUserConversations);
router.get('/conversations/:conversationId/messages', authenticate, getConversationMessages);
router.patch('/conversations/:conversationId/title', authenticate, updateConversationTitle);
router.delete('/conversations/:conversationId', authenticate, deleteConversation);
router.get('/stats', authenticate, getChatStats);

export default router;

