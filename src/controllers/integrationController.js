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

        // Buscar sitio default (OAuth) o cualquier sitio legacy (API token)
        const integration = await IntegrationConfig.findOne({
            where: {
                user_id: userId,
                integration_type: 'jira'
            },
            order: [
                ['is_default', 'DESC'], // Preferir default
                ['created_at', 'ASC']   // Luego el más antiguo
            ]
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

        // Test de conexión (detectar OAuth vs API Token)
        try {
            let testClient;
            let siteInfo = {};

            if (config.auth_type === 'oauth') {
                // OAUTH 2.0 (multi-site)
                console.log(`[testJiraConnection] Probando sitio OAuth: ${config.site_name}`);

                const accessToken = await jiraOAuthService.getValidAccessToken(integration);

                testClient = axios.create({
                    baseURL: `https://api.atlassian.com/ex/jira/${config.site_id}/rest/api/3`,
                    headers: {
                        'Authorization': `Bearer ${accessToken}`,
                        'Accept': 'application/json',
                        'Content-Type': 'application/json'
                    },
                    timeout: 10000
                });

                siteInfo = {
                    id: integration.id,
                    name: config.site_name,
                    url: config.site_url,
                    cloudId: config.site_id,
                    isDefault: integration.is_default,
                    authType: 'oauth'
                };
            } else {
                // LEGACY API TOKEN
                console.log(`[testJiraConnection] Probando sitio legacy (API token): ${config.domain}`);

                const decryptedToken = decrypt(config.api_token);

                testClient = axios.create({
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

                siteInfo = {
                    id: integration.id,
                    domain: config.domain,
                    email: config.email,
                    authType: 'apitoken'
                };
            }

            const response = await testClient.get('/myself');

            // Actualizar last_sync y status
            await integration.update({
                status: 'active',
                last_sync_at: new Date(),
                error_message: null
            });

            console.log(`[testJiraConnection] ✅ Conexión exitosa para usuario ${userId}`);

            res.json({
                success: true,
                connected: true,
                site: siteInfo,
                user: {
                    accountId: response.data.accountId,
                    displayName: response.data.displayName,
                    emailAddress: response.data.emailAddress
                },
                message: '✅ Conexión exitosa con Jira'
            });
        } catch (error) {
            console.error('[testJiraConnection] ❌ Error:', error.message);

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
        console.error('[testJiraConnection] ❌ Error general:', error);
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

        // 3. Guardar TODOS los sitios de Jira accesibles (ESPERAR a que complete)
        console.log(`[OAuth] Guardando ${sites.length} sitio(s) para usuario ${userId}...`);
        const result = await jiraOAuthService.saveMultipleSites(userId, tokens, sites);
        console.log(`[OAuth] ✅ ${result.sitesConnected} sitio(s) guardado(s) exitosamente para usuario ${userId}`);

        // 4. Redirigir directamente al frontend (redirect server-side, NO HTML con setTimeout)
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
        const redirectUrl = `${frontendUrl}/integrations?jira=success&sites=${result.sitesConnected}`;

        console.log(`[OAuth] Redirigiendo a: ${redirectUrl}`);

        // Redirect simple sin HTML intermedio (evita race conditions)
        res.redirect(redirectUrl);

    } catch (error) {
        console.error('[OAuth] ❌ Error en callback:', error.message);

        // Redirigir al frontend con error (redirect server-side)
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
        const errorMessage = encodeURIComponent(error.message);
        const redirectUrl = `${frontendUrl}/integrations?jira=error&message=${errorMessage}`;

        console.log(`[OAuth] Redirigiendo con error a: ${redirectUrl}`);

        res.redirect(redirectUrl);
    }
}
