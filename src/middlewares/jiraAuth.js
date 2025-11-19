import { IntegrationConfig } from '../models/index.js';
import { decrypt } from '../services/cryptoService.js';
import * as jiraOAuthService from '../services/jiraOAuthService.js';
import axios from 'axios';

// Configuración global (fallback)
const GLOBAL_JIRA_HOST = process.env.JIRA_HOST;
const GLOBAL_JIRA_EMAIL = process.env.JIRA_EMAIL;
const GLOBAL_JIRA_API_TOKEN = process.env.JIRA_API_TOKEN;
const JIRA_API_VERSION = process.env.JIRA_API_VERSION || '3';

/**
 * Middleware: Inyecta cliente de Jira autenticado
 *
 * MODO DUAL:
 * 1. Intenta usar configuración del usuario (integration_configs)
 * 2. Si no tiene, usa configuración global (.env) como fallback
 * 3. Si ninguna funciona, devuelve 401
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

        // PASO 1: Intentar obtener config del usuario
        const userIntegration = await IntegrationConfig.findOne({
            where: {
                user_id: userId,
                integration_type: 'jira',
                status: 'active'
            }
        });

        let jiraClient;
        let jiraSource = 'none';

        if (userIntegration) {
            // USAR CONFIGURACIÓN DEL USUARIO
            const config = userIntegration.config;

            // Detectar tipo de autenticación
            if (config.auth_type === 'oauth') {
                // AUTENTICACIÓN OAUTH 2.0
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

                jiraSource = 'user-oauth';
                req.jiraDomain = config.site_url.replace('https://', '');
                req.jiraSiteName = config.site_name;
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
        req.jiraSource = jiraSource; // 'user' o 'global'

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
