import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import { requirePermission } from '../middlewares/authorization.js';
import {
    listTeams,
    getTeam,
    createTeam,
    updateTeam,
    deleteTeam,
    addTeamMember,
    removeTeamMember,
    updateTeamMember,
    updateTeamMemberMetrics
} from '../controllers/teamController.js';

const router = express.Router();

/**
 * Rutas de gestión de equipos
 * Requieren autenticación y permisos específicos
 */

// Aplicar auth middlewares a todas las rutas
router.use(requireAuth);
router.use(attachAppUser);

// GET /api/teams - Listar todos los equipos
router.get('/', requirePermission('team:view'), listTeams);

// GET /api/teams/:id - Obtener detalles de un equipo
router.get('/:id', requirePermission('team:view'), getTeam);

// POST /api/teams - Crear nuevo equipo
router.post('/', requirePermission('team:manage'), createTeam);

// PUT /api/teams/:id - Actualizar equipo
router.put('/:id', requirePermission('team:manage'), updateTeam);

// DELETE /api/teams/:id - Eliminar equipo
router.delete('/:id', requirePermission('team:manage'), deleteTeam);

// POST /api/teams/:id/members - Agregar miembro al equipo
router.post('/:id/members', requirePermission('team:members'), addTeamMember);

// DELETE /api/teams/:id/members/:userId - Remover miembro del equipo
router.delete('/:id/members/:userId', requirePermission('team:members'), removeTeamMember);

// PUT /api/teams/:id/members/:userId - Actualizar rol de miembro
router.put('/:id/members/:userId', requirePermission('team:members'), updateTeamMember);

// PUT /api/teams/:id/members/:userId/metrics - Actualizar métricas de miembro
router.put('/:id/members/:userId/metrics', requirePermission('team:members'), updateTeamMemberMetrics);

export default router;
