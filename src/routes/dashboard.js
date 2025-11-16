import express from 'express';
import { getDashboard } from '../controllers/dashboardController.js';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import { requirePermission } from '../middlewares/authorization.js';

const router = express.Router();

router.get('/',
    requireAuth,
    attachAppUser,
    requirePermission('dashboard:view'),
    getDashboard
);

export default router;


