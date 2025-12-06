import { Permission, RolePermission } from '../models/index.js';

/**
 * Mapeo de roles a permisos (FALLBACK)
 * Este objeto se usa solo si la BD no está disponible
 * Formato: recurso:acción
 */
export const ROLE_PERMISSIONS = {
    admin: [
        'dashboard:view',
        'logs:view',
        'logs:export',
        'notifications:view',
        'team:view',
        'team:manage',
        'team:members',
        'config:view',
        'config:edit',
        'users:view',
        'users:create',
        'users:edit',
        'users:delete',
        'users:roles',
        'tasks:view',
        'tasks:create',
        'tasks:edit',
        'tasks:delete',
        'tasks:assign'
    ],
    manager: [
        'dashboard:view',
        'logs:view',
        'logs:export',
        'notifications:view',
        'team:view',
        'team:members',
        'config:view',
        'users:view',
        'tasks:view',
        'tasks:create',
        'tasks:edit',
        'tasks:assign'
    ],
    user: [
        'dashboard:view',
        'logs:view',
        'notifications:view',
        'team:view',
        'tasks:view',
        'tasks:create'
    ],
    viewer: [
        'dashboard:view',
        'notifications:view',
        'tasks:view'
    ]
};

// Cache de permisos por rol para optimizar consultas
const permissionsCache = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutos

/**
 * Obtiene los permisos de un usuario basado en su rol desde la BD
 * Con fallback al objeto hardcoded si la BD falla
 *
 * @param {Object} user - Usuario con rol
 * @returns {Promise<Array<string>>} - Lista de permisos
 */
export async function getUserPermissions(user) {
    if (!user || !user.role) {
        return [];
    }

    // Verificar cache
    const cacheKey = `role_${user.role}`;
    const cached = permissionsCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        return cached.permissions;
    }

    try {
        // Consultar permisos desde la BD
        const rolePermissions = await RolePermission.findAll({
            where: { role: user.role },
            include: [{
                model: Permission,
                as: 'permission',
                attributes: ['name', 'resource', 'action']
            }]
        });

        const permissions = rolePermissions.map(rp => rp.permission.name);

        // Guardar en cache
        permissionsCache.set(cacheKey, {
            permissions,
            timestamp: Date.now()
        });

        return permissions;
    } catch (error) {
        console.warn('Error fetching permissions from DB, using fallback:', error.message);
        // Fallback al objeto hardcoded
        return ROLE_PERMISSIONS[user.role] || [];
    }
}

/**
 * Limpia el cache de permisos
 * Útil cuando se actualizan permisos en la BD
 */
export function clearPermissionsCache() {
    permissionsCache.clear();
}

/**
 * Verifica si un usuario tiene un permiso específico
 *
 * @param {Object} user - Usuario con rol
 * @param {string} permission - Permiso a verificar (ej: 'dashboard:view')
 * @returns {Promise<boolean>}
 */
export async function hasPermission(user, permission) {
    const userPermissions = await getUserPermissions(user);
    return userPermissions.includes(permission);
}

/**
 * Verifica si un usuario tiene al menos uno de los permisos requeridos
 *
 * @param {Object} user - Usuario con rol
 * @param {...string} permissions - Permisos a verificar
 * @returns {Promise<boolean>}
 */
export async function hasAnyPermission(user, ...permissions) {
    const userPermissions = await getUserPermissions(user);
    return permissions.some(p => userPermissions.includes(p));
}

/**
 * Verifica si un usuario tiene todos los permisos requeridos
 *
 * @param {Object} user - Usuario con rol
 * @param {...string} permissions - Permisos a verificar
 * @returns {Promise<boolean>}
 */
export async function hasAllPermissions(user, ...permissions) {
    const userPermissions = await getUserPermissions(user);
    return permissions.every(p => userPermissions.includes(p));
}
