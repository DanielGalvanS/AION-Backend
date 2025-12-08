import { Team, User, UserTeam } from '../models/index.js';
import { adminClient } from '../config/supabase.js';

/**
 * GET /api/teams
 * Lista todos los equipos
 */
export async function listTeams(req, res) {
    try {
        const { active, page = 1, limit = 20 } = req.query;
        const offset = (page - 1) * limit;
        const where = {};

        if (active !== undefined) {
            where.active = active === 'true';
        }

        const { rows: teams, count } = await Team.findAndCountAll({
            where,
            include: [{
                model: UserTeam,
                as: 'memberships',
                include: [{
                    model: User,
                    as: 'user',
                    attributes: ['id', 'display_name', 'avatar_url', 'role']
                }]
            }],
            limit: parseInt(limit),
            offset,
            order: [['created_at', 'DESC']]
        });

        const teamsWithStats = teams.map(team => ({
            id: team.id,
            name: team.name,
            description: team.description,
            active: team.active,
            memberCount: team.memberships?.length || 0,
            createdAt: team.created_at,
            updatedAt: team.updated_at
        }));

        res.json({
            teams: teamsWithStats,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: count,
                pages: Math.ceil(count / limit)
            }
        });
    } catch (error) {
        console.error('Error listing teams:', error);
        res.status(500).json({
            message: error.message || 'Error al listar equipos',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.toString()
        });
    }
}

/**
 * GET /api/teams/:id
 * Obtiene detalles de un equipo específico
 */
export async function getTeam(req, res) {
    try {
        const { id } = req.params;

        const team = await Team.findByPk(id, {
            include: [{
                model: UserTeam,
                as: 'memberships',
                include: [{
                    model: User,
                    as: 'user',
                    attributes: ['id', 'display_name', 'avatar_url', 'role', 'active']
                }]
            }]
        });

        if (!team) {
            return res.status(404).json({
                message: 'Equipo no encontrado',
                error: 'TEAM_NOT_FOUND'
            });
        }

        // Obtener emails de los miembros desde Supabase
        const userIds = team.memberships?.map(m => m.user.id) || [];
        const { data: authUsers } = await adminClient.auth.admin.listUsers();
        const authUsersMap = new Map(authUsers.users.map(u => [u.id, u]));

        const members = team.memberships?.map(membership => ({
            userId: membership.user.id,
            email: authUsersMap.get(membership.user.id)?.email || null,
            displayName: membership.user.display_name,
            avatarUrl: membership.user.avatar_url,
            systemRole: membership.user.role,
            teamRole: membership.role,
            active: membership.user.active,
            joinedAt: membership.joined_at,
            assignedMetrics: membership.assigned_metrics || []
        })) || [];

        res.json({
            id: team.id,
            name: team.name,
            description: team.description,
            active: team.active,
            createdAt: team.created_at,
            updatedAt: team.updated_at,
            members
        });
    } catch (error) {
        console.error('Error getting team:', error);
        res.status(500).json({
            message: 'Error al obtener equipo',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * POST /api/teams
 * Crea un nuevo equipo
 */
export async function createTeam(req, res) {
    try {
        const { name, description } = req.body;

        if (!name) {
            return res.status(400).json({
                message: 'El nombre del equipo es requerido',
                error: 'VALIDATION_ERROR'
            });
        }

        const team = await Team.create({
            name,
            description,
            active: true,
            created_at: new Date(),
            updated_at: new Date()
        });

        res.status(201).json({
            message: 'Equipo creado exitosamente',
            team: {
                id: team.id,
                name: team.name,
                description: team.description,
                active: team.active,
                createdAt: team.created_at
            }
        });
    } catch (error) {
        console.error('Error creating team:', error);
        res.status(500).json({
            message: 'Error al crear equipo',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * PUT /api/teams/:id
 * Actualiza un equipo existente
 */
export async function updateTeam(req, res) {
    try {
        const { id } = req.params;
        const { name, description, active } = req.body;

        const team = await Team.findByPk(id);

        if (!team) {
            return res.status(404).json({
                message: 'Equipo no encontrado',
                error: 'TEAM_NOT_FOUND'
            });
        }

        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (description !== undefined) updateData.description = description;
        if (active !== undefined) updateData.active = active;
        updateData.updated_at = new Date();

        await team.update(updateData);

        res.json({
            message: 'Equipo actualizado exitosamente',
            team: {
                id: team.id,
                name: team.name,
                description: team.description,
                active: team.active,
                updatedAt: team.updated_at
            }
        });
    } catch (error) {
        console.error('Error updating team:', error);
        res.status(500).json({
            message: 'Error al actualizar equipo',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * DELETE /api/teams/:id
 * Elimina un equipo (soft delete, marca como inactivo)
 */
export async function deleteTeam(req, res) {
    try {
        const { id } = req.params;

        const team = await Team.findByPk(id);

        if (!team) {
            return res.status(404).json({
                message: 'Equipo no encontrado',
                error: 'TEAM_NOT_FOUND'
            });
        }

        await team.update({
            active: false,
            updated_at: new Date()
        });

        res.json({
            message: 'Equipo eliminado exitosamente'
        });
    } catch (error) {
        console.error('Error deleting team:', error);
        res.status(500).json({
            message: 'Error al eliminar equipo',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * POST /api/teams/:id/members
 * Agrega un miembro a un equipo
 */
export async function addTeamMember(req, res) {
    try {
        const { id } = req.params;
        const { userId, role = 'member' } = req.body;

        if (!userId) {
            return res.status(400).json({
                message: 'El ID del usuario es requerido',
                error: 'VALIDATION_ERROR'
            });
        }

        // Verificar que el equipo existe
        const team = await Team.findByPk(id);
        if (!team) {
            return res.status(404).json({
                message: 'Equipo no encontrado',
                error: 'TEAM_NOT_FOUND'
            });
        }

        // Verificar que el usuario existe
        const user = await User.findByPk(userId);
        if (!user) {
            return res.status(404).json({
                message: 'Usuario no encontrado',
                error: 'USER_NOT_FOUND'
            });
        }

        // Verificar si ya es miembro
        const existingMembership = await UserTeam.findOne({
            where: {
                user_id: userId,
                team_id: id
            }
        });

        if (existingMembership) {
            return res.status(400).json({
                message: 'El usuario ya es miembro de este equipo',
                error: 'ALREADY_MEMBER'
            });
        }

        // Crear la membresía
        const membership = await UserTeam.create({
            user_id: userId,
            team_id: id,
            role,
            joined_at: new Date(),
            created_at: new Date()
        });

        res.status(201).json({
            message: 'Miembro agregado exitosamente',
            membership: {
                userId: membership.user_id,
                teamId: membership.team_id,
                role: membership.role,
                joinedAt: membership.joined_at
            }
        });
    } catch (error) {
        console.error('Error adding team member:', error);
        res.status(500).json({
            message: 'Error al agregar miembro al equipo',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * DELETE /api/teams/:id/members/:userId
 * Remueve un miembro de un equipo
 */
export async function removeTeamMember(req, res) {
    try {
        const { id, userId } = req.params;

        const membership = await UserTeam.findOne({
            where: {
                user_id: userId,
                team_id: id
            }
        });

        if (!membership) {
            return res.status(404).json({
                message: 'El usuario no es miembro de este equipo',
                error: 'NOT_MEMBER'
            });
        }

        await membership.destroy();

        res.json({
            message: 'Miembro removido exitosamente'
        });
    } catch (error) {
        console.error('Error removing team member:', error);
        res.status(500).json({
            message: 'Error al remover miembro del equipo',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * PUT /api/teams/:id/members/:userId
 * Actualiza el rol de un miembro en el equipo
 */
export async function updateTeamMember(req, res) {
    try {
        const { id, userId } = req.params;
        const { role } = req.body;

        if (!role) {
            return res.status(400).json({
                message: 'El rol es requerido',
                error: 'VALIDATION_ERROR'
            });
        }

        const membership = await UserTeam.findOne({
            where: {
                user_id: userId,
                team_id: id
            }
        });

        if (!membership) {
            return res.status(404).json({
                message: 'El usuario no es miembro de este equipo',
                error: 'NOT_MEMBER'
            });
        }

        await membership.update({ role });

        res.json({
            message: 'Rol del miembro actualizado exitosamente',
            membership: {
                userId: membership.user_id,
                teamId: membership.team_id,
                role: membership.role
            }
        });
    } catch (error) {
        console.error('Error updating team member:', error);
        res.status(500).json({
            message: 'Error al actualizar rol del miembro',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * PUT /api/teams/:id/members/:userId/metrics
 * Actualiza las métricas asignadas a un miembro del equipo
 */
export async function updateTeamMemberMetrics(req, res) {
    try {
        const { id: teamId, userId } = req.params;
        const { metrics } = req.body;

        // Validar que metrics sea un array
        if (!Array.isArray(metrics)) {
            return res.status(400).json({
                message: 'El campo metrics debe ser un array',
                error: 'VALIDATION_ERROR'
            });
        }

        // Verificar que el equipo existe y está activo
        const team = await Team.findOne({
            where: {
                id: teamId,
                active: true
            }
        });

        if (!team) {
            return res.status(404).json({
                message: 'Equipo no encontrado',
                error: 'TEAM_NOT_FOUND'
            });
        }

        // Verificar que el usuario es miembro del equipo
        const membership = await UserTeam.findOne({
            where: {
                team_id: teamId,
                user_id: userId
            }
        });

        if (!membership) {
            return res.status(404).json({
                message: 'El usuario no es miembro de este equipo',
                error: 'MEMBER_NOT_FOUND'
            });
        }

        // Actualizar las métricas asignadas
        await membership.update({
            assigned_metrics: metrics,
            updated_at: new Date()
        });

        res.json({
            message: 'Métricas actualizadas exitosamente',
            member: {
                userId: membership.user_id,
                teamId: membership.team_id,
                assignedMetrics: membership.assigned_metrics || []
            }
        });
    } catch (error) {
        console.error('Error al actualizar métricas:', error);
        res.status(500).json({
            message: 'Error al actualizar métricas',
            error: 'INTERNAL_SERVER_ERROR',
            details: error.toString()
        });
    }
}
