import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import { injectJiraAuth } from '../middlewares/jiraAuth.js';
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
    getAssignableUsers,
    getIssueTransitions,
    searchIssuesJQL,
    transitionIssue
} from '../controllers/jiraController.js';
import {
    getWorkflowAnalysis,
    getOptimalFlow,
    saveOptimalFlow,
    suggestOptimalFlow,
    compareOptimalFlow,
    executeAction
} from '../controllers/workflowController.js';

const router = express.Router();

/**
 * Rutas de integración con Jira
 * Sistema DUAL: Usa config de usuario o global como fallback
 */

// Aplicar auth middlewares
router.use(requireAuth);
router.use(attachAppUser);

// Middleware Jira (dual mode: usuario o global)
router.use(injectJiraAuth);

// Test de conexión
router.get('/test', testConnection);

// Proyectos
router.get('/projects', listProjects);
router.get('/projects/:key', getProject);

// Issues
router.get('/issues', searchIssues);
router.get('/search', searchIssuesJQL);
router.get('/issues/:key', getIssue);
router.post('/issues', createIssue);
router.put('/issues/:key', updateIssue);
router.post('/issues/:key/comment', addComment);

// Metadata y utilidades
router.get('/metadata', getMetadata);
router.get('/users/assignable', getAssignableUsers);

// Transiciones de workflow
router.get('/issues/:key/transitions', getIssueTransitions);
router.post('/issues/:key/transition', transitionIssue);

// Análisis de workflow
router.get('/workflow/analysis', getWorkflowAnalysis);

// Flujo óptimo
router.get('/workflow/optimal-flow', getOptimalFlow);
router.post('/workflow/optimal-flow', saveOptimalFlow);
router.post('/workflow/suggest-optimal', suggestOptimalFlow);
router.get('/workflow/compare-optimal', compareOptimalFlow);

// Ejecutar acciones de sugerencias
router.post('/workflow/execute-action', executeAction);

export default router;