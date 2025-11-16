import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import { getUserPermissions } from '../config/permissions.js';

const router = express.Router();

// Aplicar auth middlewares a todas las rutas
router.use(requireAuth);
router.use(attachAppUser);

/**
 * GET /api/me
 * Obtiene la información del usuario autenticado junto con sus permisos
 */
router.get('/', async (req, res) => {
    try {
        const permissions = await getUserPermissions(req.appUser);

        // Organizar permisos por recurso para facilitar el uso en frontend
        const permissionsByResource = permissions.reduce((acc, perm) => {
            const [resource, action] = perm.split(':');
            if (!acc[resource]) {
                acc[resource] = [];
            }
            acc[resource].push(action);
            return acc;
        }, {});

        res.json({
            user: {
                id: req.appUser.id,
                email: req.user.email,
                displayName: req.appUser.display_name,
                role: req.appUser.role,
                avatarUrl: req.appUser.avatar_url,
                active: req.appUser.active,
                lastActivityAt: req.appUser.last_activity_at
            },
            permissions: permissions,  // Array: ['dashboard:view', 'logs:view', ...]
            permissionsByResource: permissionsByResource  // Objeto: { dashboard: ['view'], logs: ['view', 'export'], ... }
        });
    } catch (error) {
        console.error('Error en /api/me:', error);
        res.status(500).json({
            message: 'Error al obtener información del usuario',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
});

export default router;
