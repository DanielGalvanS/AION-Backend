import { getUserPermissions } from '../config/permissions.js';

/**
 * Middleware para verificar que el usuario tenga al menos uno de los permisos requeridos
 *
 * @param {...string} requiredPermissions - Permisos requeridos (ej: 'dashboard:view', 'logs:view')
 * @returns {Function} Express middleware
 *
 * @example
 * router.get('/dashboard',
 *   requireAuth,
 *   attachAppUser,
 *   requirePermission('dashboard:view'),
 *   getDashboard
 * )
 */
export function requirePermission(...requiredPermissions) {
    return async (req, res, next) => {
        // Verificar que el usuario esté autenticado
        if (!req.appUser) {
            return res.status(401).json({
                message: 'No autenticado',
                error: 'UNAUTHORIZED'
            });
        }

        try {
            // Obtener permisos del usuario basado en su rol
            const userPermissions = await getUserPermissions(req.appUser);

            // Verificar si tiene al menos uno de los permisos requeridos
            const hasPermission = requiredPermissions.some(required =>
                userPermissions.includes(required)
            );

            if (!hasPermission) {
                return res.status(403).json({
                    message: 'No tienes permiso para acceder a este recurso',
                    error: 'FORBIDDEN',
                    required: requiredPermissions,
                    currentRole: req.appUser.role
                });
            }

            // Agregar permisos al request para uso posterior en controladores
            req.userPermissions = userPermissions;

            next();
        } catch (error) {
            console.error('Error checking permissions:', error);
            return res.status(500).json({
                message: 'Error verificando permisos',
                error: 'INTERNAL_ERROR'
            });
        }
    };
}

/**
 * Middleware para verificar que el usuario tenga TODOS los permisos requeridos
 *
 * @param {...string} requiredPermissions - Permisos requeridos
 * @returns {Function} Express middleware
 *
 * @example
 * router.post('/reports',
 *   requireAuth,
 *   attachAppUser,
 *   requireAllPermissions('reports:view', 'reports:create'),
 *   createReport
 * )
 */
export function requireAllPermissions(...requiredPermissions) {
    return async (req, res, next) => {
        if (!req.appUser) {
            return res.status(401).json({
                message: 'No autenticado',
                error: 'UNAUTHORIZED'
            });
        }

        try {
            const userPermissions = await getUserPermissions(req.appUser);

            // Verificar que tenga TODOS los permisos
            const hasAllPermissions = requiredPermissions.every(required =>
                userPermissions.includes(required)
            );

            if (!hasAllPermissions) {
                return res.status(403).json({
                    message: 'No tienes todos los permisos requeridos para acceder a este recurso',
                    error: 'FORBIDDEN',
                    required: requiredPermissions,
                    currentRole: req.appUser.role
                });
            }

            req.userPermissions = userPermissions;
            next();
        } catch (error) {
            console.error('Error checking permissions:', error);
            return res.status(500).json({
                message: 'Error verificando permisos',
                error: 'INTERNAL_ERROR'
            });
        }
    };
}

/**
 * Middleware para verificar que el usuario sea admin
 *
 * @returns {Function} Express middleware
 *
 * @example
 * router.delete('/users/:id', requireAuth, attachAppUser, requireAdmin, deleteUser)
 */
export async function requireAdmin(req, res, next) {
    if (!req.appUser) {
        return res.status(401).json({
            message: 'No autenticado',
            error: 'UNAUTHORIZED'
        });
    }

    if (req.appUser.role !== 'admin') {
        return res.status(403).json({
            message: 'Esta acción requiere privilegios de administrador',
            error: 'FORBIDDEN',
            currentRole: req.appUser.role
        });
    }

    try {
        req.userPermissions = await getUserPermissions(req.appUser);
        next();
    } catch (error) {
        console.error('Error getting admin permissions:', error);
        return res.status(500).json({
            message: 'Error verificando permisos de administrador',
            error: 'INTERNAL_ERROR'
        });
    }
}
