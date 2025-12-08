import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import { listActiveUsers } from '../controllers/userController.js';

const router = express.Router();

/**
 * Rutas públicas de usuarios
 * Para operaciones básicas como listar usuarios para asignar tareas
 */

// Aplicar auth middlewares
router.use(requireAuth);
router.use(attachAppUser);

// GET /api/users - Listar usuarios activos (simple, para dropdowns)
router.get('/', listActiveUsers);

export default router;
