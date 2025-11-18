import express from 'express';
import {
    createOrGetConversation,
    getUserConversations,
    getConversationMessages,
    createMessage,
    recordToolUsage,
    updateConversationTitle,
    deleteConversation,
} from '../controllers/chatController.js';
import { requireAuth } from '../middlewares/auth.js';

const router = express.Router();

router.post('/message', createMessage);
router.post('/tool-usage', recordToolUsage);
router.post('/conversations', requireAuth, createOrGetConversation);
router.get('/conversations', requireAuth, getUserConversations);
router.get('/conversations/:conversationId/messages', requireAuth, getConversationMessages);
router.patch('/conversations/:conversationId/title', requireAuth, updateConversationTitle);
router.delete('/conversations/:conversationId', requireAuth, deleteConversation);

export default router;

