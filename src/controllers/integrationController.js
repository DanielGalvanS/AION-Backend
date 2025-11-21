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
 * Inicia el flujo OAuth 2.0 - Devuelve URL de autorización
 */
export async function connectJira(req, res) {
    try {
        const userId = req.appUser.id;

        // Generar URL de autorización con state (incluye userId)
        const authUrl = jiraOAuthService.getAuthorizationUrl(userId);

        // Devolver URL en JSON para que el frontend haga el redirect
        res.json({
            success: true,
            authUrl,
            message: 'Redirect user to this URL to authorize Jira'
        });
    } catch (error) {
        console.error('Error initiating OAuth:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to generate authorization URL',
            message: error.message
        });
    }
}

// Endpoint de testing eliminado - usar /jira/connect en producción

/**
 * GET /api/integrations/jira/sites
 * Listar todos los sitios de Jira conectados por el usuario
 */
export async function getJiraSites(req, res) {
    try {
        const userId = req.appUser.id;

        const sites = await IntegrationConfig.findAll({
            where: {
                user_id: userId,
                integration_type: 'jira'
            },
            order: [
                ['is_default', 'DESC'],  // Default primero
                ['created_at', 'ASC']    // Luego por antigüedad
            ]
        });

        const formattedSites = sites.map(site => ({
            id: site.id,
            siteId: site.site_id,
            cloudId: site.config.site_id,
            name: site.config.site_name,
            url: site.config.site_url,
            isDefault: site.is_default,
            status: site.status,
            connectedAt: site.created_at,
            lastSync: site.last_sync_at,
            errorMessage: site.error_message
        }));

        res.json({
            sites: formattedSites,
            totalSites: formattedSites.length
        });
    } catch (error) {
        console.error('Error getting Jira sites:', error);
        res.status(500).json({
            message: 'Error al obtener sitios de Jira',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * DELETE /api/integrations/jira/sites/:siteId
 * Desconectar un sitio específico de Jira
 */
export async function deleteJiraSite(req, res) {
    try {
        const userId = req.appUser.id;
        const { siteId } = req.params;

        const site = await IntegrationConfig.findOne({
            where: {
                id: siteId,
                user_id: userId,
                integration_type: 'jira'
            }
        });

        if (!site) {
            return res.status(404).json({
                message: 'Sitio no encontrado',
                error: 'NOT_FOUND'
            });
        }

        const wasDefault = site.is_default;
        const siteName = site.config.site_name;

        await site.destroy();

        // Si era el sitio default, marcar otro como default
        if (wasDefault) {
            const remainingSites = await IntegrationConfig.findAll({
                where: {
                    user_id: userId,
                    integration_type: 'jira'
                },
                limit: 1,
                order: [['created_at', 'ASC']]
            });

            if (remainingSites.length > 0) {
                await remainingSites[0].update({ is_default: true });
            }
        }

        res.json({
            success: true,
            message: `Sitio ${siteName} desconectado exitosamente`
        });
    } catch (error) {
        console.error('Error deleting Jira site:', error);
        res.status(500).json({
            message: 'Error al desconectar sitio',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * PUT /api/integrations/jira/sites/:siteId/default
 * Marcar un sitio como predeterminado
 */
export async function setDefaultJiraSite(req, res) {
    try {
        const userId = req.appUser.id;
        const { siteId } = req.params;

        // Verificar que el sitio existe y pertenece al usuario
        const site = await IntegrationConfig.findOne({
            where: {
                id: siteId,
                user_id: userId,
                integration_type: 'jira'
            }
        });

        if (!site) {
            return res.status(404).json({
                message: 'Sitio no encontrado',
                error: 'NOT_FOUND'
            });
        }

        // Desmarcar todos los sitios como default
        await IntegrationConfig.update(
            { is_default: false },
            {
                where: {
                    user_id: userId,
                    integration_type: 'jira'
                }
            }
        );

        // Marcar el sitio seleccionado como default
        await site.update({ is_default: true });

        res.json({
            success: true,
            message: `${site.config.site_name} marcado como sitio predeterminado`,
            defaultSiteId: site.id
        });
    } catch (error) {
        console.error('Error setting default site:', error);
        res.status(500).json({
            message: 'Error al establecer sitio predeterminado',
            error: 'INTERNAL_SERVER_ERROR'
        });
    }
}

/**
 * GET /api/integrations/jira/sites/:siteId/test
 * Probar conexión de un sitio específico
 */
export async function testJiraSite(req, res) {
    try {
        const userId = req.appUser.id;
        const { siteId } = req.params;

        const site = await IntegrationConfig.findOne({
            where: {
                id: siteId,
                user_id: userId,
                integration_type: 'jira'
            }
        });

        if (!site) {
            return res.status(404).json({
                connected: false,
                message: 'Sitio no encontrado',
                error: 'NOT_FOUND'
            });
        }

        const config = site.config;

        // Obtener access token válido (con refresh automático)
        try {
            const accessToken = await jiraOAuthService.getValidAccessToken(site);

            // Test de conexión
            const testClient = axios.create({
                baseURL: `https://api.atlassian.com/ex/jira/${config.site_id}/rest/api/3`,
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                },
                timeout: 10000
            });

            const response = await testClient.get('/myself');

            // Actualizar status
            await site.update({
                status: 'active',
                last_sync_at: new Date(),
                error_message: null
            });

            res.json({
                connected: true,
                site: {
                    id: site.id,
                    name: config.site_name,
                    url: config.site_url,
                    cloudId: config.site_id
                },
                user: {
                    accountId: response.data.accountId,
                    email: response.data.emailAddress,
                    displayName: response.data.displayName
                },
                message: '✅ Conexión exitosa'
            });
        } catch (error) {
            console.error('Site connection test failed:', error.message);

            // Actualizar status a error
            await site.update({
                status: 'error',
                error_message: error.response?.data?.message || error.message
            });

            res.status(400).json({
                connected: false,
                error: error.response?.data?.message || error.message,
                message: 'Error al conectar con el sitio'
            });
        }
    } catch (error) {
        console.error('Error testing Jira site:', error);
        res.status(500).json({
            connected: false,
            message: 'Error al probar conexión',
            error: 'INTERNAL_SERVER_ERROR'
        });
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

        // 3. Guardar TODOS los sitios de Jira accesibles
        const result = await jiraOAuthService.saveMultipleSites(userId, tokens, sites);

        // 5. Devolver HTML que maneja popup O redirect normal
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

        res.send(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Jira Conectado</title>
                <style>
                    body {
                        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        height: 100vh;
                        margin: 0;
                        background: linear-gradient(135deg, #0052CC 0%, #2684FF 100%);
                    }
                    .container {
                        text-align: center;
                        background: white;
                        padding: 3rem;
                        border-radius: 1rem;
                        box-shadow: 0 20px 60px rgba(0,0,0,0.3);
                        max-width: 400px;
                    }
                    .success-icon {
                        font-size: 4rem;
                        margin-bottom: 1rem;
                    }
                    h2 {
                        color: #0052CC;
                        margin: 0 0 0.5rem 0;
                    }
                    p {
                        color: #666;
                        margin: 0;
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="success-icon">✅</div>
                    <h2>¡Jira Conectado!</h2>
                    <p id="message">Esta ventana se cerrará automáticamente...</p>
                </div>
                <script>
                    (function() {
                        console.log('📤 OAuth callback ejecutándose...');

                        // Si es popup: enviar mensaje al padre y cerrar
                        if (window.opener) {
                            console.log('✅ Popup detectado - enviando mensaje al padre');

                            window.opener.postMessage(
                                { type: 'jira-oauth-success' },
                                '${frontendUrl}'
                            );

                            document.getElementById('message').textContent =
                                'Cerrando ventana...';

                            setTimeout(() => {
                                window.close();
                            }, 1000);
                        } else {
                            // Fallback: navegación completa (no es popup)
                            console.log('ℹ️ No es popup - redirigiendo desde cliente');

                            document.getElementById('message').textContent =
                                'Redirigiendo a la aplicación...';

                            setTimeout(() => {
                                window.location.href = '${frontendUrl}/integrations?jira=success';
                            }, 1500);
                        }
                    })();
                </script>
            </body>
            </html>
        `);

    } catch (error) {
        console.error('Error in OAuth callback:', error);

        // Devolver HTML con error (popup o redirect)
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

        res.send(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Error en Conexión</title>
                <style>
                    body {
                        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        height: 100vh;
                        margin: 0;
                        background: linear-gradient(135deg, #dc2626 0%, #ef4444 100%);
                    }
                    .container {
                        text-align: center;
                        background: white;
                        padding: 3rem;
                        border-radius: 1rem;
                        box-shadow: 0 20px 60px rgba(0,0,0,0.3);
                        max-width: 400px;
                    }
                    .error-icon {
                        font-size: 4rem;
                        margin-bottom: 1rem;
                    }
                    h2 {
                        color: #dc2626;
                        margin: 0 0 0.5rem 0;
                    }
                    p {
                        color: #666;
                        margin: 0;
                        font-size: 0.875rem;
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="error-icon">❌</div>
                    <h2>Error al Conectar</h2>
                    <p>${error.message}</p>
                    <p id="message" style="margin-top: 1rem;">Esta ventana se cerrará automáticamente...</p>
                </div>
                <script>
                    (function() {
                        console.error('❌ OAuth callback error:', '${error.message}');

                        // Si es popup: enviar mensaje de error al padre
                        if (window.opener) {
                            console.log('✅ Popup detectado - enviando error al padre');

                            window.opener.postMessage(
                                {
                                    type: 'jira-oauth-error',
                                    error: '${error.message}'
                                },
                                '${frontendUrl}'
                            );

                            document.getElementById('message').textContent =
                                'Cerrando ventana...';

                            setTimeout(() => {
                                window.close();
                            }, 2000);
                        } else {
                            // Fallback: navegación completa
                            console.log('ℹ️ No es popup - redirigiendo desde cliente');

                            document.getElementById('message').textContent =
                                'Redirigiendo a la aplicación...';

                            setTimeout(() => {
                                window.location.href = '${frontendUrl}/integrations?jira=error&message=${encodeURIComponent(error.message)}';
                            }, 2000);
                        }
                    })();
                </script>
            </body>
            </html>
        `);
    }
}
