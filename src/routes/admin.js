import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import { requirePermission } from '../middlewares/authorization.js';
import {
    listUsers,
    getUser,
    createUser,
    updateUser,
    deactivateUser,
    activateUser
} from '../controllers/userController.js';

const router = express.Router();

/**
 * Rutas de administración de usuarios
 * Todas requieren autenticación y permisos específicos
 */

// Aplicar auth middlewares a todas las rutas
router.use(requireAuth);
router.use(attachAppUser);

// GET /api/admin/users - Listar todos los usuarios
router.get('/users', requirePermission('users:view'), listUsers);

// GET /api/admin/users/:id - Obtener detalles de un usuario
router.get('/users/:id', requirePermission('users:view'), getUser);

// POST /api/admin/users - Crear nuevo usuario
router.post('/users', requirePermission('users:create'), createUser);

// PUT /api/admin/users/:id - Actualizar usuario
router.put('/users/:id', requirePermission('users:edit'), updateUser);

// DELETE /api/admin/users/:id - Desactivar usuario
router.delete('/users/:id', requirePermission('users:delete'), deactivateUser);

// POST /api/admin/users/:id/activate - Reactivar usuario
router.post('/users/:id/activate', requirePermission('users:edit'), activateUser);

export default router;
