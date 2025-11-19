import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import {
    testConnection,
    listProjects,
    getProject,
    searchIssues,
    getIssue,
    createIssue,
    updateIssue,
    addComment,
    getMetadata,
    getAssignableUsers
} from '../controllers/jiraController.js';

const router = express.Router();

/**
 * Rutas de integración con Jira
 * TEMPORALMENTE SIN AUTH PARA TESTING
 */

// Aplicar auth middlewares
// TODO: Descomentar después de testing
router.use(requireAuth);
router.use(attachAppUser);

// Test de conexión
router.get('/test', testConnection);

// Proyectos
router.get('/projects', listProjects);
router.get('/projects/:key', getProject);

// Issues
router.get('/issues', searchIssues);
router.get('/issues/:key', getIssue);
router.post('/issues', createIssue);
router.put('/issues/:key', updateIssue);
router.post('/issues/:key/comment', addComment);

// Metadata y utilidades
router.get('/metadata', getMetadata);
router.get('/users/assignable', getAssignableUsers);

export default router;
