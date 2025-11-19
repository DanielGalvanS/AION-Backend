import { IntegrationConfig } from '../models/index.js';
import { encrypt, decrypt } from '../services/cryptoService.js';
import axios from 'axios';
import * as jiraOAuthService from '../services/jiraOAuthService.js';

/**
 * POST /api/integrations/jira/config
 * Guardar configuración de Jira del usuario
 */
export async function saveJiraConfig(req, res) {
    try {
        const userId = req.appUser.id;
        const { domain, email, apiToken } = req.body;

        // Validaciones
        if (!domain || !email || !apiToken) {
            return res.status(400).json({
                message: 'domain, email y apiToken son requeridos',
                error: 'VALIDATION_ERROR'
            });
        }

        // Validar formato de domain
        if (!domain.includes('atlassian.net')) {
            return res.status(400).json({
                message: 'El domain debe ser formato *.atlassian.net',
                error: 'INVALID_DOMAIN'
            });
        }

        // Test de conexión antes de guardar
        try {
            const testClient = axios.create({
                baseURL: `https://${domain}/rest/api/3`,
                auth: {
                    username: email,
                    password: apiToken
                },
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                },
                timeout: 10000
            });

            await testClient.get('/myself');
        } catch (error) {
            console.error('Jira connection test failed:', error.message);
            return res.status(400).json({
                message: 'No se pudo conectar a Jira. Verifica tus credenciales.',
                error: 'CONNECTION_FAILED',
                details: error.response?.data?.message || error.message
            });
        }

        // Encriptar API token
        const encryptedToken = encrypt(apiToken);

        // Guardar en BD (upsert)
        const [integration, created] = await IntegrationConfig.upsert({
            user_id: userId,
            integration_type: 'jira',
            config: {
                domain,
                email,
                api_token: encryptedToken
            },
            status: 'active',
            last_sync_at: new Date(),
            error_message: null
        }, {
            returning: true,
            conflictFields: ['user_id', 'integration_type']
        });

        res.json({
            success: true,
            message: created ? '✅ Configuración de Jira guardada' : '✅ Configuración de Jira actualizada',
            integration: {
                id: integration.id,
                type: 'jira',
                status: integration.status,
                domain,
                email,
                lastSync: integration.last_sync_at,
                connected: true
            }
        });
    } catch (error) {
        console.error('Error saving Jira config:', error);
        res.status(500).json({
            message: 'Error al guardar configuración',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * GET /api/integrations/jira/config
 * Obtener configuración actual de Jira del usuario
 */
export async function getJiraConfig(req, res) {
    try {
        const userId = req.appUser.id;

        const integration = await IntegrationConfig.findOne({
            where: {
                user_id: userId,
                integration_type: 'jira'
            }
        });

        if (!integration) {
            return res.json({
                integration: null,
                connected: false
            });
        }

        const config = integration.config;

        res.json({
            integration: {
                id: integration.id,
                type: 'jira',
                status: integration.status,
                domain: config.domain,
                email: config.email,
                lastSync: integration.last_sync_at,
                errorMessage: integration.error_message,
                connected: integration.status === 'active'
            }
        });
    } catch (error) {
        console.error('Error getting Jira config:', error);
        res.status(500).json({
            message: 'Error al obtener configuración',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * DELETE /api/integrations/jira/config
 * Eliminar configuración de Jira del usuario
 */
export async function deleteJiraConfig(req, res) {
    try {
        const userId = req.appUser.id;

        const deleted = await IntegrationConfig.destroy({
            where: {
                user_id: userId,
                integration_type: 'jira'
            }
        });

        if (!deleted) {
            return res.status(404).json({
                message: 'No hay configuración de Jira para eliminar',
                error: 'NOT_FOUND'
            });
        }

        res.json({
            success: true,
            message: 'Configuración de Jira eliminada'
        });
    } catch (error) {
        console.error('Error deleting Jira config:', error);
        res.status(500).json({
            message: 'Error al eliminar configuración',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * GET /api/integrations/jira/test
 * Test de conexión con Jira usando config del usuario
 */
export async function testJiraConnection(req, res) {
    try {
        const userId = req.appUser.id;

        const integration = await IntegrationConfig.findOne({
            where: {
                user_id: userId,
                integration_type: 'jira'
            }
        });

        if (!integration) {
            return res.status(404).json({
                success: false,
                connected: false,
                message: 'No hay configuración de Jira',
                error: 'NOT_CONFIGURED'
            });
        }

        const config = integration.config;
        const decryptedToken = decrypt(config.api_token);

        // Test de conexión
        try {
            const testClient = axios.create({
                baseURL: `https://${config.domain}/rest/api/3`,
                auth: {
                    username: config.email,
                    password: decryptedToken
                },
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                },
                timeout: 10000
            });

            const response = await testClient.get('/myself');

            // Actualizar last_sync y status
            await integration.update({
                status: 'active',
                last_sync_at: new Date(),
                error_message: null
            });

            res.json({
                success: true,
                connected: true,
                user: {
                    accountId: response.data.accountId,
                    displayName: response.data.displayName,
                    emailAddress: response.data.emailAddress
                },
                message: '✅ Conexión exitosa con Jira'
            });
        } catch (error) {
            console.error('Jira connection test failed:', error.message);

            // Actualizar status a error
            await integration.update({
                status: 'error',
                error_message: error.response?.data?.message || error.message
            });

            res.status(400).json({
                success: false,
                connected: false,
                error: error.response?.data?.message || error.message,
                message: 'Error al conectar con Jira'
            });
        }
    } catch (error) {
        console.error('Error testing Jira connection:', error);
        res.status(500).json({
            success: false,
            connected: false,
            message: 'Error al probar conexión',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * GET /api/integrations/jira/connect
 * Inicia el flujo OAuth 2.0 - Redirige a Atlassian
 */
export async function connectJira(req, res) {
    try {
        const userId = req.appUser.id;

        // Generar URL de autorización con state (incluye userId)
        const authUrl = jiraOAuthService.getAuthorizationUrl(userId);

        // Redirigir a Atlassian
        res.redirect(authUrl);
    } catch (error) {
        console.error('Error initiating OAuth:', error);

        // Redirigir al frontend con error
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
        res.redirect(`${frontendUrl}/settings?jira=error&message=${encodeURIComponent('Failed to initiate connection')}`);
    }
}

/**
 * GET /api/integrations/jira/connect-test?userId=xxx
 * SOLO DESARROLLO - Inicia OAuth sin autenticación
 */
export async function connectJiraTest(req, res) {
    try {
        // SOLO PERMITIR EN DESARROLLO
        if (process.env.NODE_ENV === 'production') {
            return res.status(403).json({
                error: 'This endpoint is only available in development'
            });
        }

        const { userId } = req.query;

        if (!userId) {
            return res.status(400).json({
                error: 'userId query parameter is required',
                example: '/api/integrations/jira/connect-test?userId=YOUR_USER_UUID'
            });
        }

        // Generar URL de autorización con state (incluye userId)
        const authUrl = jiraOAuthService.getAuthorizationUrl(userId);

        // Redirigir a Atlassian
        res.redirect(authUrl);
    } catch (error) {
        console.error('Error initiating OAuth:', error);

        // Redirigir al frontend con error
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
        res.redirect(`${frontendUrl}/settings?jira=error&message=${encodeURIComponent('Failed to initiate connection')}`);
    }
}

/**
 * GET /api/integrations/jira/callback
 * Callback de OAuth 2.0 - Recibe el code y completa el flujo
 * NOTA: Esta ruta NO requiere autenticación porque el userId viene en el state
 */
export async function jiraCallback(req, res) {
    try {
        const { code, state } = req.query;

        // Validar que tenemos code y state
        if (!code || !state) {
            throw new Error('Missing code or state parameter');
        }

        // Extraer y validar userId del state
        let stateData;
        try {
            stateData = JSON.parse(Buffer.from(state, 'base64').toString('utf8'));
        } catch (error) {
            throw new Error('Invalid state format');
        }

        const userId = stateData.userId;

        // Validar state (CSRF protection: timestamp, nonce)
        if (!jiraOAuthService.validateState(state, userId)) {
            throw new Error('Invalid or expired state parameter');
        }

        // 1. Intercambiar code por tokens
        const tokens = await jiraOAuthService.exchangeCodeForTokens(code);

        // 2. Obtener sitios accesibles
        const sites = await jiraOAuthService.getAccessibleResources(tokens.access_token);

        if (sites.length === 0) {
            throw new Error('No accessible Jira sites found');
        }

        // 3. Usar el primer sitio (o el que tenga scopes de Jira)
        const jiraSite = sites.find(site =>
            site.scopes.some(scope => scope.includes('jira'))
        ) || sites[0];

        // 4. Guardar configuración OAuth
        const result = await jiraOAuthService.saveOAuthConfig(userId, tokens, jiraSite);

        // 5. Redirigir al frontend con éxito
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
        res.redirect(`${frontendUrl}/settings?jira=success&site=${encodeURIComponent(jiraSite.name)}`);

    } catch (error) {
        console.error('Error in OAuth callback:', error);

        // Redirigir al frontend con error
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
        res.redirect(`${frontendUrl}/settings?jira=error&message=${encodeURIComponent(error.message)}`);
    }
}
