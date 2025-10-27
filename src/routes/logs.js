import express from 'express';
import { getLogs } from '../controllers/logsController.js';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import { requirePermission } from '../middlewares/authorization.js';

const router = express.Router();

router.get('/',
    requireAuth,
    attachAppUser,
    requirePermission('logs:view'),
    getLogs
);

export default router;


