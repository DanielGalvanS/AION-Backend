import { User, UserTeam, Team } from '../models/index.js';
import { clearPermissionsCache } from '../config/permissions.js';
import { adminClient } from '../config/supabase.js';

/**
 * GET /api/admin/users
 * Lista todos los usuarios del sistema
 */
export async function listUsers(req, res) {
    try {
        if (!adminClient) {
            return res.status(500).json({
                message: 'Servicio no disponible: falta configuración de admin',
                error: 'ADMIN_CLIENT_NOT_CONFIGURED'
            });
        }

        const {
            page = 1,
            limit = 20,
            role,
            active,
            search
        } = req.query;

        const offset = (page - 1) * limit;
        const where = {};

        // Filtros opcionales
        if (role) where.role = role;
        if (active !== undefined) where.active = active === 'true';

        // Búsqueda por nombre o email
        let users;
        let count;

        if (search) {
            const { data: authUsers, error: authError } = await adminClient.auth.admin.listUsers();

            if (authError) {
                console.error('Error fetching auth users:', authError);
                throw new Error('Error al obtener usuarios de autenticación');
            }

            const searchLower = search.toLowerCase();
            const filteredAuthUsers = authUsers.users.filter(u =>
                u.email.toLowerCase().includes(searchLower)
            );
            const userIds = filteredAuthUsers.map(u => u.id);

            users = await User.findAll({
                where: {
                    ...where,
                    id: userIds
                },
                include: [{
                    model: UserTeam,
                    as: 'userTeams',
                    include: [{
                        model: Team,
                        as: 'team'
                    }]
                }],
                limit: parseInt(limit),
                offset,
                order: [['created_at', 'DESC']]
            });

            count = users.length;
        } else {
            const result = await User.findAndCountAll({
                where,
                include: [{
                    model: UserTeam,
                    as: 'userTeams',
                    include: [{
                        model: Team,
                        as: 'team'
                    }]
                }],
                limit: parseInt(limit),
                offset,
                order: [['created_at', 'DESC']]
            });

            users = result.rows;
            count = result.count;
        }

        // Obtener emails de Supabase Auth
        const { data: authUsers, error: authError } = await adminClient.auth.admin.listUsers();

        if (authError) {
            console.error('Error fetching auth users for emails:', authError);
            throw new Error('Error al obtener información de autenticación');
        }

        const authUsersMap = new Map(authUsers.users.map(u => [u.id, u]));

        const usersWithEmails = users.map(user => ({
            id: user.id,
            email: authUsersMap.get(user.id)?.email || null,
            displayName: user.display_name,
            avatarUrl: user.avatar_url,
            role: user.role,
            active: user.active,
            lastActivityAt: user.last_activity_at,
            createdAt: user.created_at,
            teams: user.userTeams?.map(ut => ({
                id: ut.team.id,
                name: ut.team.name,
                role: ut.role
            })) || []
        }));

        res.json({
            users: usersWithEmails,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: count,
                pages: Math.ceil(count / limit)
            }
        });
    } catch (error) {
        console.error('Error listing users:', error);
        res.status(500).json({
            message: error.message || 'Error al listar usuarios',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.toString()
        });
    }
}

/**
 * GET /api/admin/users/:id
 * Obtiene detalles de un usuario específico
 */
export async function getUser(req, res) {
    try {
        const { id } = req.params;

        const user = await User.findByPk(id, {
            include: [{
                model: UserTeam,
                as: 'userTeams',
                include: [{
                    model: Team,
                    as: 'team'
                }]
            }]
        });

        if (!user) {
            return res.status(404).json({
                message: 'Usuario no encontrado',
                error: 'USER_NOT_FOUND'
            });
        }

        // Obtener email de Supabase Auth
        const { data: authUser } = await adminClient.auth.admin.getUserById(id);

        res.json({
            id: user.id,
            email: authUser?.user?.email || null,
            displayName: user.display_name,
            avatarUrl: user.avatar_url,
            role: user.role,
            active: user.active,
            lastActivityAt: user.last_activity_at,
            createdAt: user.created_at,
            updatedAt: user.updated_at,
            teams: user.userTeams?.map(ut => ({
                id: ut.team.id,
                name: ut.team.name,
                role: ut.role,
                joinedAt: ut.joined_at
            })) || []
        });
    } catch (error) {
        console.error('Error getting user:', error);
        res.status(500).json({
            message: 'Error al obtener usuario',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * POST /api/admin/users
 * Crea un nuevo usuario en Supabase Auth y en la BD local
 */
export async function createUser(req, res) {
    try {
        const { email, password, displayName, role = 'user', avatarUrl } = req.body;

        // Validar datos requeridos
        if (!email || !password) {
            return res.status(400).json({
                message: 'Email y contraseña son requeridos',
                error: 'VALIDATION_ERROR'
            });
        }

        // Validar rol
        const validRoles = ['admin', 'manager', 'user', 'viewer'];
        if (role && !validRoles.includes(role)) {
            return res.status(400).json({
                message: `Rol inválido. Debe ser uno de: ${validRoles.join(', ')}`,
                error: 'INVALID_ROLE'
            });
        }

        // Crear usuario en Supabase Auth
        const { data, error } = await adminClient.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: {
                display_name: displayName || email.split('@')[0],
                avatar_url: avatarUrl,
                role
            }
        });

        if (error) {
            console.error('Error creating user in Supabase:', error);
            return res.status(400).json({
                message: error.message || 'Error al crear usuario en Supabase',
                error: 'SUPABASE_ERROR'
            });
        }

        // El trigger handle_new_user() creará automáticamente el usuario en public.users
        // Esperar un momento para que se complete el trigger
        await new Promise(resolve => setTimeout(resolve, 500));

        // Obtener el usuario creado
        const user = await User.findByPk(data.user.id);

        if (!user) {
            // Si no se creó por el trigger, crearlo manualmente
            await User.create({
                id: data.user.id,
                display_name: displayName || email.split('@')[0],
                avatar_url: avatarUrl,
                role,
                active: true
            });
        }

        // Limpiar cache de permisos
        clearPermissionsCache();

        res.status(201).json({
            message: 'Usuario creado exitosamente',
            user: {
                id: data.user.id,
                email: data.user.email,
                displayName: displayName || email.split('@')[0],
                role,
                active: true
            }
        });
    } catch (error) {
        console.error('Error creating user:', error);
        res.status(500).json({
            message: 'Error al crear usuario',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * PUT /api/admin/users/:id
 * Actualiza un usuario existente
 */
export async function updateUser(req, res) {
    try {
        const { id } = req.params;
        const { displayName, role, avatarUrl, active } = req.body;

        const user = await User.findByPk(id);

        if (!user) {
            return res.status(404).json({
                message: 'Usuario no encontrado',
                error: 'USER_NOT_FOUND'
            });
        }

        // Validar rol si se está cambiando
        if (role) {
            const validRoles = ['admin', 'manager', 'user', 'viewer'];
            if (!validRoles.includes(role)) {
                return res.status(400).json({
                    message: `Rol inválido. Debe ser uno de: ${validRoles.join(', ')}`,
                    error: 'INVALID_ROLE'
                });
            }
        }

        // Actualizar usuario en la BD local
        const updateData = {};
        if (displayName !== undefined) updateData.display_name = displayName;
        if (role !== undefined) updateData.role = role;
        if (avatarUrl !== undefined) updateData.avatar_url = avatarUrl;
        if (active !== undefined) updateData.active = active;
        updateData.updated_at = new Date();

        await user.update(updateData);

        // Actualizar metadatos en Supabase si es necesario
        if (displayName !== undefined || role !== undefined || avatarUrl !== undefined) {
            const { data: authUser } = await adminClient.auth.admin.getUserById(id);
            const currentMetadata = authUser.user.user_metadata || {};

            await adminClient.auth.admin.updateUserById(id, {
                user_metadata: {
                    ...currentMetadata,
                    ...(displayName !== undefined && { display_name: displayName }),
                    ...(role !== undefined && { role }),
                    ...(avatarUrl !== undefined && { avatar_url: avatarUrl })
                }
            });
        }

        // Limpiar cache de permisos si cambió el rol
        if (role !== undefined) {
            clearPermissionsCache();
        }

        res.json({
            message: 'Usuario actualizado exitosamente',
            user: {
                id: user.id,
                displayName: user.display_name,
                role: user.role,
                avatarUrl: user.avatar_url,
                active: user.active,
                updatedAt: user.updated_at
            }
        });
    } catch (error) {
        console.error('Error updating user:', error);
        res.status(500).json({
            message: 'Error al actualizar usuario',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * DELETE /api/admin/users/:id
 * Desactiva un usuario (soft delete)
 */
export async function deactivateUser(req, res) {
    try {
        const { id } = req.params;

        // Prevenir que un admin se desactive a sí mismo
        if (id === req.appUser.id) {
            return res.status(400).json({
                message: 'No puedes desactivar tu propia cuenta',
                error: 'CANNOT_DEACTIVATE_SELF'
            });
        }

        const user = await User.findByPk(id);

        if (!user) {
            return res.status(404).json({
                message: 'Usuario no encontrado',
                error: 'USER_NOT_FOUND'
            });
        }

        await user.update({
            active: false,
            updated_at: new Date()
        });

        res.json({
            message: 'Usuario desactivado exitosamente',
            user: {
                id: user.id,
                active: user.active
            }
        });
    } catch (error) {
        console.error('Error deactivating user:', error);
        res.status(500).json({
            message: 'Error al desactivar usuario',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * POST /api/admin/users/:id/activate
 * Reactiva un usuario desactivado
 */
export async function activateUser(req, res) {
    try {
        const { id } = req.params;

        const user = await User.findByPk(id);

        if (!user) {
            return res.status(404).json({
                message: 'Usuario no encontrado',
                error: 'USER_NOT_FOUND'
            });
        }

        await user.update({
            active: true,
            updated_at: new Date()
        });

        res.json({
            message: 'Usuario activado exitosamente',
            user: {
                id: user.id,
                active: user.active
            }
        });
    } catch (error) {
        console.error('Error activating user:', error);
        res.status(500).json({
            message: 'Error al activar usuario',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * GET /api/users
 * Lista usuarios activos (simplificado para dropdowns)
 */
export async function listActiveUsers(req, res) {
    try {
        if (!adminClient) {
            return res.status(500).json({
                message: 'Servicio no disponible: falta configuración de admin',
                error: 'ADMIN_CLIENT_NOT_CONFIGURED'
            });
        }

        // Obtener solo usuarios activos
        const users = await User.findAll({
            where: { active: true },
            attributes: ['id', 'display_name', 'avatar_url', 'role'],
            order: [['display_name', 'ASC']],
            limit: 100
        });

        // Obtener emails de Supabase Auth
        const { data: authUsers, error: authError } = await adminClient.auth.admin.listUsers();

        if (authError) {
            console.error('Error fetching auth users for emails:', authError);
            // Continuar sin emails si falla
        }

        const authUsersMap = new Map(authUsers?.users?.map(u => [u.id, u]) || []);

        const usersWithEmails = users.map(user => ({
            id: user.id,
            email: authUsersMap.get(user.id)?.email || null,
            display_name: user.display_name,
            avatar_url: user.avatar_url,
            role: user.role
        }));

        res.json({
            users: usersWithEmails
        });
    } catch (error) {
        console.error('Error listing active users:', error);
        res.status(500).json({
            message: error.message || 'Error al listar usuarios',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}
