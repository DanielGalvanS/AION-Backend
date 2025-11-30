import express from 'express';
import {
    createOrGetConversation,
    getUserConversations,
    getConversationMessages,
    deleteConversation,
    sendMessage,
} from '../controllers/chatController.js';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';

const router = express.Router();

router.use(requireAuth, attachAppUser);

router.post('/conversations', createOrGetConversation);
router.get('/conversations', getUserConversations);
router.get('/conversations/:conversationId/messages', getConversationMessages);
router.delete('/conversations/:conversationId', deleteConversation);
router.post('/message', sendMessage);

export default router;

