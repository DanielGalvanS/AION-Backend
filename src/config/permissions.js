/**
 * Mapeo de roles a permisos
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
        'config:view',
        'config:edit'
    ],
    manager: [
        'dashboard:view',
        'logs:view',
        'logs:export',
        'notifications:view',
        'team:view',
        'config:view'
    ],
    user: [
        'dashboard:view',
        'logs:view',
        'notifications:view',
        'team:view'
    ],
    viewer: [
        'dashboard:view',
        'notifications:view'
    ]
};

/**
 * Obtiene los permisos de un usuario basado en su rol
 * Esta función está diseñada para ser fácilmente reemplazada
 * cuando se migre a un sistema de claims granulares en BD
 *
 * @param {Object} user - Usuario con rol
 * @returns {Array<string>} - Lista de permisos
 */
export function getUserPermissions(user) {
    if (!user || !user.role) {
        return [];
    }

    return ROLE_PERMISSIONS[user.role] || [];
}

/**
 * Verifica si un usuario tiene un permiso específico
 *
 * @param {Object} user - Usuario con rol
 * @param {string} permission - Permiso a verificar (ej: 'dashboard:view')
 * @returns {boolean}
 */
export function hasPermission(user, permission) {
    const userPermissions = getUserPermissions(user);
    return userPermissions.includes(permission);
}

/**
 * Verifica si un usuario tiene al menos uno de los permisos requeridos
 *
 * @param {Object} user - Usuario con rol
 * @param {...string} permissions - Permisos a verificar
 * @returns {boolean}
 */
export function hasAnyPermission(user, ...permissions) {
    const userPermissions = getUserPermissions(user);
    return permissions.some(p => userPermissions.includes(p));
}

/**
 * Verifica si un usuario tiene todos los permisos requeridos
 *
 * @param {Object} user - Usuario con rol
 * @param {...string} permissions - Permisos a verificar
 * @returns {boolean}
 */
export function hasAllPermissions(user, ...permissions) {
    const userPermissions = getUserPermissions(user);
    return permissions.every(p => userPermissions.includes(p));
}
