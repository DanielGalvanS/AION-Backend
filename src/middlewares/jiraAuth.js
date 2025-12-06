import { IntegrationConfig } from '../models/index.js';
import { decrypt } from '../services/cryptoService.js';
import * as jiraOAuthService from '../services/jiraOAuthService.js';
import axios from 'axios';
import { Op } from 'sequelize';

// Configuración global (fallback)
const GLOBAL_JIRA_HOST = process.env.JIRA_HOST;
const GLOBAL_JIRA_EMAIL = process.env.JIRA_EMAIL;
const GLOBAL_JIRA_API_TOKEN = process.env.JIRA_API_TOKEN;
const JIRA_API_VERSION = process.env.JIRA_API_VERSION || '3';

/**
 * Middleware: Inyecta cliente de Jira autenticado (MULTI-SITE)
 *
 * MODO MULTI-SITE:
 * 1. Lee siteId de query param (?siteId=xxx) o header (X-Jira-Site-Id)
 * 2. Si hay siteId: usa ese sitio específico
 * 3. Si NO hay siteId: usa el sitio marcado como default (is_default = true)
 * 4. Si no tiene ningún sitio: usa configuración global (.env) como fallback
 */
export async function injectJiraAuth(req, res, next) {
    try {
        const userId = req.appUser?.id;

        if (!userId) {
            return res.status(401).json({
                error: 'User not authenticated',
                message: 'No se pudo identificar al usuario'
            });
        }

        // PASO 1: Determinar qué sitio usar
        const requestedSiteId = req.query.siteId || req.headers['x-jira-site-id'];

        let userIntegration;

        if (requestedSiteId) {
            // Buscar sitio específico
            userIntegration = await IntegrationConfig.findOne({
                where: {
                    id: requestedSiteId,
                    user_id: userId,
                    integration_type: 'jira',
                    status: 'active'
                }
            });

            if (!userIntegration) {
                return res.status(404).json({
                    error: 'Site not found',
                    message: `Sitio ${requestedSiteId} no encontrado o no activo`,
                    hint: 'GET /api/integrations/jira/sites para ver sitios disponibles'
                });
            }
        } else {
            // Buscar sitio default
            userIntegration = await IntegrationConfig.findOne({
                where: {
                    user_id: userId,
                    integration_type: 'jira',
                    status: 'active',
                    is_default: true
                }
            });

            // Si no hay default, usar el primero disponible
            if (!userIntegration) {
                userIntegration = await IntegrationConfig.findOne({
                    where: {
                        user_id: userId,
                        integration_type: 'jira',
                        status: 'active'
                    },
                    order: [['created_at', 'DESC']]  // ✅ Usar el más reciente en lugar del primero
                });
            }
        }

        let jiraClient;
        let jiraSource = 'none';

        if (userIntegration) {
            // USAR CONFIGURACIÓN DEL USUARIO
            const config = userIntegration.config;

            // Detectar tipo de autenticación
            if (config.auth_type === 'oauth') {
                // AUTENTICACIÓN OAUTH 2.0
                try {
                    const accessToken = await jiraOAuthService.getValidAccessToken(userIntegration);

                    jiraClient = axios.create({
                        baseURL: `https://api.atlassian.com/ex/jira/${config.site_id}/rest/api/${JIRA_API_VERSION}`,
                        headers: {
                            'Authorization': `Bearer ${accessToken}`,
                            'Accept': 'application/json',
                            'Content-Type': 'application/json'
                        },
                        timeout: 10000
                    });

                    // Interceptor para retry automático en caso de 401
                    const currentIntegration = userIntegration;
                    jiraClient.interceptors.response.use(
                        response => response,
                        async error => {
                            const originalRequest = error.config;

                            // Si es 401 y no hemos reintentado ya
                            if (error.response?.status === 401 && !originalRequest._retry) {
                                originalRequest._retry = true;

                                console.log(`🔄 [jiraAuth] 401 recibido, refrescando token y reintentando...`);

                                try {
                                    // Recargar integración para tener datos frescos
                                    await currentIntegration.reload();

                                    // Obtener nuevo token (forzará refresh si es necesario)
                                    const newToken = await jiraOAuthService.getValidAccessToken(currentIntegration);

                                    // Actualizar header y reintentar
                                    originalRequest.headers.Authorization = `Bearer ${newToken}`;

                                    console.log(`✅ [jiraAuth] Token refrescado, reintentando request...`);
                                    return axios(originalRequest);
                                } catch (refreshError) {
                                    console.error(`❌ [jiraAuth] Error al refrescar token en retry:`, refreshError.message);
                                    return Promise.reject(refreshError);
                                }
                            }

                            return Promise.reject(error);
                        }
                    );

                    jiraSource = 'user-oauth';
                    req.jiraDomain = config.site_url.replace('https://', '');
                    req.jiraSiteName = config.site_name;
                } catch (error) {
                    // Si es un error permanente (refresh token revocado), intentar con otro sitio
                    if (error.isPermanent) {
                        console.warn(`⚠️  Sitio ${config.site_name} tiene token revocado. Intentando con otro sitio...`);

                        // Buscar otro sitio activo
                        let alternateSite = null;
                        try {
                            alternateSite = await IntegrationConfig.findOne({
                                where: {
                                    user_id: userId,
                                    integration_type: 'jira',
                                    status: 'active',
                                    id: { [Op.ne]: userIntegration.id }  // Excluir el actual
                                },
                                order: [['created_at', 'DESC']]
                            });
                        } catch (dbError) {
                            console.error('Error buscando sitio alternativo:', dbError);
                        }

                        if (alternateSite) {
                            const altAccessToken = await jiraOAuthService.getValidAccessToken(alternateSite);
                            const altConfig = alternateSite.config;

                            jiraClient = axios.create({
                                baseURL: `https://api.atlassian.com/ex/jira/${altConfig.site_id}/rest/api/${JIRA_API_VERSION}`,
                                headers: {
                                    'Authorization': `Bearer ${altAccessToken}`,
                                    'Accept': 'application/json',
                                    'Content-Type': 'application/json'
                                },
                                timeout: 10000
                            });

                            // Interceptor para retry automático en sitio alternativo
                            const altIntegration = alternateSite;
                            jiraClient.interceptors.response.use(
                                response => response,
                                async error => {
                                    const originalRequest = error.config;
                                    if (error.response?.status === 401 && !originalRequest._retry) {
                                        originalRequest._retry = true;
                                        console.log(`🔄 [jiraAuth] 401 en sitio alternativo, refrescando...`);
                                        try {
                                            await altIntegration.reload();
                                            const newToken = await jiraOAuthService.getValidAccessToken(altIntegration);
                                            originalRequest.headers.Authorization = `Bearer ${newToken}`;
                                            return axios(originalRequest);
                                        } catch (refreshError) {
                                            console.error(`❌ [jiraAuth] Error en retry sitio alternativo:`, refreshError.message);
                                            return Promise.reject(refreshError);
                                        }
                                    }
                                    return Promise.reject(error);
                                }
                            );

                            jiraSource = 'user-oauth';
                            req.jiraDomain = altConfig.site_url.replace('https://', '');
                            req.jiraSiteName = altConfig.site_name;
                        } else {
                            // No hay otros sitios activos - devolver error 401
                            console.error(`❌ Token revocado y sin sitios alternativos para usuario ${userId}`);
                            return res.status(401).json({
                                error: 'Jira authentication expired',
                                message: 'Tu conexión con Jira ha expirado. Por favor reconecta tu cuenta.',
                                code: 'JIRA_TOKEN_REVOKED',
                                hint: 'POST /api/integrations/jira/oauth/authorize'
                            });
                        }
                    } else {
                        // Error no permanente - propagar para manejo genérico
                        console.error('Error OAuth no permanente:', error.message);
                        return res.status(500).json({
                            error: 'Jira authentication error',
                            message: error.message
                        });
                    }
                }
            } else {
                // AUTENTICACIÓN LEGACY (API TOKEN)
                const decryptedToken = decrypt(config.api_token);

                jiraClient = axios.create({
                    baseURL: `https://${config.domain}/rest/api/${JIRA_API_VERSION}`,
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

                jiraSource = 'user-apitoken';
                req.jiraDomain = config.domain;
                req.jiraEmail = config.email;
            }
        } else if (GLOBAL_JIRA_HOST && GLOBAL_JIRA_EMAIL && GLOBAL_JIRA_API_TOKEN) {
            // FALLBACK: USAR CONFIGURACIÓN GLOBAL
            jiraClient = axios.create({
                baseURL: `${GLOBAL_JIRA_HOST}/rest/api/${JIRA_API_VERSION}`,
                auth: {
                    username: GLOBAL_JIRA_EMAIL,
                    password: GLOBAL_JIRA_API_TOKEN
                },
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                },
                timeout: 10000
            });

            jiraSource = 'global';
            req.jiraDomain = GLOBAL_JIRA_HOST.replace('https://', '');
            req.jiraEmail = GLOBAL_JIRA_EMAIL;

            console.log(`⚠️  Usuario ${userId} usando Jira global (no configurado)`);
        } else {
            // NO HAY CONFIGURACIÓN DISPONIBLE
            return res.status(401).json({
                error: 'Jira not configured',
                message: 'Please connect your Jira account first',
                hint: 'POST /api/integrations/jira/config'
            });
        }

        // Inyectar cliente en request
        req.jiraClient = jiraClient;
        req.jiraSource = jiraSource; // 'user-oauth', 'user-apitoken', o 'global'

        // Inyectar información del sitio activo
        if (userIntegration) {
            req.jiraSiteId = userIntegration.id;
            req.jiraSiteName = userIntegration.config.site_name || userIntegration.config.domain;
            req.jiraSiteUrl = userIntegration.config.site_url || `https://${userIntegration.config.domain}`;
            req.jiraCloudId = userIntegration.config.site_id;
        }

        next();
    } catch (error) {
        console.error('Jira auth middleware error:', error);
        return res.status(500).json({
            error: 'Authentication failed',
            message: 'Error al autenticar con Jira'
        });
    }
}

/**
 * Middleware opcional: Solo permite config de usuario (sin fallback global)
 */
export async function requireUserJiraAuth(req, res, next) {
    try {
        const userId = req.appUser?.id;

        if (!userId) {
            return res.status(401).json({
                error: 'User not authenticated'
            });
        }

        const userIntegration = await IntegrationConfig.findOne({
            where: {
                user_id: userId,
                integration_type: 'jira',
                status: 'active'
            }
        });

        if (!userIntegration) {
            return res.status(401).json({
                error: 'Jira not configured',
                message: 'Debes conectar tu cuenta de Jira primero',
                hint: 'POST /api/integrations/jira/config'
            });
        }

        const config = userIntegration.config;
        const decryptedToken = decrypt(config.api_token);

        const jiraClient = axios.create({
            baseURL: `https://${config.domain}/rest/api/${JIRA_API_VERSION}`,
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

        req.jiraClient = jiraClient;
        req.jiraDomain = config.domain;
        req.jiraEmail = config.email;
        req.jiraSource = 'user';

        next();
    } catch (error) {
        console.error('User Jira auth error:', error);
        return res.status(500).json({
            error: 'Authentication failed',
            message: 'Error al autenticar con Jira'
        });
    }
}
