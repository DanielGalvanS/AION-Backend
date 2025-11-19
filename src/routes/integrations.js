import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { attachAppUser } from '../middlewares/attachAppUser.js';
import {
    saveJiraConfig,
    getJiraConfig,
    deleteJiraConfig,
    testJiraConnection,
    connectJira,
    connectJiraTest,
    jiraCallback
} from '../controllers/integrationController.js';

const router = express.Router();

/**
 * Rutas de configuración de integraciones
 * Todas requieren autenticación
 */

// Jira Integration - OAuth 2.0
// Nota: /callback NO requiere auth porque el userId viene en el state parameter
router.get('/jira/connect', requireAuth, attachAppUser, connectJira);     // Inicia OAuth (requiere auth)
router.get('/jira/connect-test', connectJiraTest);                         // Testing (sin auth, solo dev)
router.get('/jira/callback', jiraCallback);                                // Callback (sin auth, usa state)

// Aplicar auth middlewares para el resto de rutas
router.use(requireAuth);
router.use(attachAppUser);

// Jira Integration - Legacy API Token (mantener por compatibilidad)
router.post('/jira/config', saveJiraConfig);
router.get('/jira/config', getJiraConfig);
router.delete('/jira/config', deleteJiraConfig);
router.get('/jira/test', testJiraConnection);

export default router;
