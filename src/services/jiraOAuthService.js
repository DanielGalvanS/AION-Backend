import axios from 'axios';
import crypto from 'crypto';
import { encrypt, decrypt } from './cryptoService.js';
import { IntegrationConfig } from '../models/index.js';

// Configuración OAuth desde .env
const OAUTH_CLIENT_ID = process.env.JIRA_OAUTH_CLIENT_ID;
const OAUTH_CLIENT_SECRET = process.env.JIRA_OAUTH_CLIENT_SECRET;
const OAUTH_CALLBACK_URL = process.env.JIRA_OAUTH_CALLBACK_URL;

const ATLASSIAN_AUTH_URL = 'https://auth.atlassian.com/authorize';
const ATLASSIAN_TOKEN_URL = 'https://auth.atlassian.com/oauth/token';
const ATLASSIAN_RESOURCES_URL = 'https://api.atlassian.com/oauth/token/accessible-resources';

// Scopes para Jira (incluyendo Jira Software/Agile)
const JIRA_SCOPES = [
    // Jira Platform - acceso completo
    'read:jira-work',
    'write:jira-work',
    'read:jira-user',
    // Classic scopes - incluyen Agile API
    'manage:jira-project',
    'manage:jira-configuration',
    // Offline access para refresh tokens
    'offline_access'
].join(' ');

// Lock para evitar race conditions en refresh de tokens
// Key: viserId, Value: Promise que se resuelve cuando termina el refresh
const refreshLocks = new Map();

/**
 * Genera URL de autorización de Atlassian
 * @param {string} userId - ID del usuario para vincular después
 * @returns {string} URL para redirigir al usuario
 */
export function getAuthorizationUrl(userId) {
    // State para CSRF protection (incluye userId para vincular después)
    const state = Buffer.from(JSON.stringify({
        userId,
        nonce: crypto.randomBytes(16).toString('hex'),
        timestamp: Date.now()
    })).toString('base64');

    const params = new URLSearchParams({
        audience: 'api.atlassian.com',
        client_id: OAUTH_CLIENT_ID,
        scope: JIRA_SCOPES,
        redirect_uri: OAUTH_CALLBACK_URL,
        state,
        response_type: 'code',
        prompt: 'consent'  // FORZAR re-consent para obtener nuevos scopes
    });

    return `${ATLASSIAN_AUTH_URL}?${params.toString()}`;
}

/**
 * Valida el state (CSRF protection)
 * @param {string} state - State recibido del callback
 * @param {string} expectedUserId - ID del usuario esperado
 * @returns {boolean}
 */
export function validateState(state, expectedUserId) {
    try {
        const decoded = JSON.parse(Buffer.from(state, 'base64').toString('utf8'));

        // Verificar que el userId coincida
        if (decoded.userId !== expectedUserId) {
            return false;
        }

        // Verificar que no haya expirado (máximo 10 minutos)
        const tenMinutes = 10 * 60 * 1000;
        if (Date.now() - decoded.timestamp > tenMinutes) {
            return false;
        }

        return true;
    } catch (error) {
        return false;
    }
}

/**
 * Intercambia authorization code por access/refresh tokens
 * @param {string} code - Authorization code de Atlassian
 * @returns {Promise<Object>} Tokens
 */
export async function exchangeCodeForTokens(code) {
    try {
        const response = await axios.post(ATLASSIAN_TOKEN_URL, {
            grant_type: 'authorization_code',
            client_id: OAUTH_CLIENT_ID,
            client_secret: OAUTH_CLIENT_SECRET,
            code,
            redirect_uri: OAUTH_CALLBACK_URL
        }, {
            headers: {
                'Content-Type': 'application/json'
            }
        });

        console.log(`🔐 [exchangeCodeForTokens] Scopes solicitados: ${JIRA_SCOPES}`);
        console.log(`🔐 [exchangeCodeForTokens] Scopes otorgados: ${response.data.scope}`);

        // Verificar si hay scopes faltantes
        const requestedScopes = JIRA_SCOPES.split(' ');
        const grantedScopes = response.data.scope?.split(' ') || [];
        const missingScopes = requestedScopes.filter(s => !grantedScopes.includes(s));
        if (missingScopes.length > 0) {
            console.warn(`⚠️  [exchangeCodeForTokens] Scopes NO otorgados: ${missingScopes.join(', ')}`);
            console.warn(`   Verifica que estén habilitados en la App de Atlassian Developer Console`);
        }

        return {
            access_token: response.data.access_token,
            refresh_token: response.data.refresh_token,
            expires_in: response.data.expires_in, // segundos
            scope: response.data.scope
        };
    } catch (error) {
        console.error('Error exchanging code for tokens:', error.response?.data || error.message);
        throw new Error('Failed to exchange authorization code');
    }
}

/**
 * Obtiene los sitios de Atlassian accesibles con el access token
 * @param {string} accessToken - Access token de OAuth
 * @returns {Promise<Array>} Lista de sitios accesibles
 */
export async function getAccessibleResources(accessToken) {
    try {
        const response = await axios.get(ATLASSIAN_RESOURCES_URL, {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Accept': 'application/json'
            }
        });

        return response.data.map(site => ({
            id: site.id,
            url: site.url,
            name: site.name,
            scopes: site.scopes,
            avatarUrl: site.avatarUrl
        }));
    } catch (error) {
        console.error('Error getting accessible resources:', error.response?.data || error.message);
        throw new Error('Failed to get accessible Jira sites');
    }
}

/**
 * Renueva el access token usando refresh token con retry logic
 * @param {string} refreshToken - Refresh token encriptado
 * @param {number} retryCount - Número de reintentos (uso interno)
 * @returns {Promise<Object>} Nuevos tokens
 * @throws {RefreshTokenRevokedError} Si el refresh token está revocado (error permanente)
 * @throws {Error} Si falla después de todos los reintentos
 */
export async function refreshAccessToken(refreshToken, retryCount = 0) {
    const MAX_RETRIES = 2;
    const RETRY_DELAY_MS = 1000; // 1 segundo base

    try {
        const decryptedRefreshToken = decrypt(refreshToken);

        const response = await axios.post(ATLASSIAN_TOKEN_URL, {
            grant_type: 'refresh_token',
            client_id: OAUTH_CLIENT_ID,
            client_secret: OAUTH_CLIENT_SECRET,
            refresh_token: decryptedRefreshToken
        }, {
            headers: {
                'Content-Type': 'application/json'
            },
            timeout: 10000
        });

        return {
            access_token: response.data.access_token,
            refresh_token: response.data.refresh_token || decryptedRefreshToken,
            expires_in: response.data.expires_in
        };
    } catch (error) {
        const errorData = error.response?.data;
        const statusCode = error.response?.status;

        // Detectar tipo de error
        const isRevoked = errorData?.error === 'invalid_grant' ||
                          errorData?.error === 'unauthorized_client' ||
                          errorData?.error_description?.includes('refresh_token');
        const isConfigError = errorData?.error === 'invalid_client';
        const isNetworkError = !error.response || statusCode >= 500 || error.code === 'ECONNABORTED';

        // ERROR PERMANENTE: Refresh token revocado
        if (isRevoked) {
            const revokedError = new Error('Refresh token revoked');
            revokedError.name = 'RefreshTokenRevokedError';
            revokedError.isPermanent = true;
            throw revokedError;
        }

        // ERROR DE CONFIGURACIÓN: Credenciales OAuth incorrectas
        if (isConfigError) {
            const configError = new Error('Invalid OAuth client configuration');
            configError.name = 'OAuthConfigError';
            configError.isPermanent = true;
            throw configError;
        }

        // ERROR TEMPORAL: Reintentar con backoff exponencial
        if (isNetworkError && retryCount < MAX_RETRIES) {
            const delay = RETRY_DELAY_MS * Math.pow(2, retryCount);
            console.log(`⚠️  Error temporal al refrescar token (intento ${retryCount + 1}/${MAX_RETRIES + 1}). Reintentando en ${delay}ms...`);

            await new Promise(resolve => setTimeout(resolve, delay));
            return refreshAccessToken(refreshToken, retryCount + 1);
        }

        // Si llegamos aquí, agotamos los reintentos
        console.error('❌ Error refreshing access token:', errorData || error.message);
        throw new Error(`Failed to refresh access token: ${errorData?.error_description || error.message}`);
    }
}

/**
 * Guarda la configuración OAuth del usuario para UN SOLO sitio
 * @param {string} userId - ID del usuario
 * @param {Object} tokens - Access y refresh tokens
 * @param {Object} site - Sitio de Jira a guardar
 * @param {boolean} isDefault - Si este sitio debe ser el predeterminado
 * @returns {Promise<Object>} Configuración guardada
 */
export async function saveOAuthConfig(userId, tokens, site, isDefault = false) {
    try {
        const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);

        const config = {
            auth_type: 'oauth',
            access_token: encrypt(tokens.access_token),
            refresh_token: encrypt(tokens.refresh_token),
            expires_at: expiresAt.toISOString(),
            last_token_refresh: new Date().toISOString(), // Timestamp del guardado inicial
            site_id: site.id,
            site_url: site.url,
            site_name: site.name,
            scopes: tokens.scope
        };

        console.log(`🔐 [saveOAuthConfig] Guardando tokens para sitio: ${site.name}`);
        console.log(`   - Access token (primeros 20): ${tokens.access_token.substring(0, 20)}...`);
        console.log(`   - Refresh token (primeros 20): ${tokens.refresh_token.substring(0, 20)}...`);
        console.log(`   - Expires in: ${tokens.expires_in} segundos`);
        console.log(`   - Calculated expires_at: ${expiresAt.toISOString()}`);
        console.log(`   - Encrypted access_token length: ${config.access_token.length}`);
        console.log(`   - Encrypted refresh_token length: ${config.refresh_token.length}`);

        // Si este sitio debe ser default, desmarcar otros sitios
        if (isDefault) {
            await IntegrationConfig.update(
                { is_default: false },
                {
                    where: {
                        user_id: userId,
                        integration_type: 'jira',
                        is_default: true
                    }
                }
            );
        }

        const [integration, created] = await IntegrationConfig.upsert({
            user_id: userId,
            integration_type: 'jira',
            site_id: site.id,
            config,
            is_default: isDefault,
            status: 'active',
            last_sync_at: new Date()
        }, {
            conflictFields: ['user_id', 'integration_type', 'site_id'],
            returning: true
        });

        return {
            created,
            integration: {
                id: integration.id,
                site_id: site.id,
                site_name: site.name,
                site_url: site.url,
                is_default: integration.is_default,
                status: integration.status
            }
        };
    } catch (error) {
        console.error('Error saving OAuth config:', error);
        throw new Error('Failed to save Jira OAuth configuration');
    }
}

/**
 * Guarda MÚLTIPLES sitios de Jira para un usuario
 * @param {string} userId - ID del usuario
 * @param {Object} tokens - Access y refresh tokens (compartidos entre sitios)
 * @param {Array} sites - Array de sitios accesibles
 * @returns {Promise<Object>} Resumen de sitios guardados
 */
export async function saveMultipleSites(userId, tokens, sites) {
    try {
        const savedSites = [];

        // Filtrar solo sitios con scopes de Jira
        const jiraSites = sites.filter(site =>
            site.scopes && site.scopes.some(scope => scope.includes('jira'))
        );

        if (jiraSites.length === 0) {
            throw new Error('No Jira sites found in accessible resources');
        }

        console.log(`[saveMultipleSites] Filtramos ${jiraSites.length} sitios con scopes de Jira`);

        // Verificar si el usuario ya tiene sitios conectados
        const existingSites = await IntegrationConfig.findAll({
            where: {
                user_id: userId,
                integration_type: 'jira'
            }
        });

        const hasExistingSites = existingSites.length > 0;
        console.log(`[saveMultipleSites] Usuario tiene ${existingSites.length} sitios existentes`);

        // Guardar cada sitio de Jira secuencialmente (ESPERAR cada uno)
        for (let i = 0; i < jiraSites.length; i++) {
            const site = jiraSites[i];
            // El primer sitio es default SOLO si no hay sitios existentes
            const isDefault = !hasExistingSites && i === 0;

            console.log(`[saveMultipleSites] Guardando sitio ${i + 1}/${jiraSites.length}: ${site.name} (default: ${isDefault})`);

            // IMPORTANTE: await asegura que el INSERT/UPDATE complete antes de continuar
            const result = await saveOAuthConfig(userId, tokens, site, isDefault);
            savedSites.push(result.integration);

            console.log(`[saveMultipleSites] ✅ Sitio ${site.name} guardado con ID: ${result.integration.id}`);
        }

        console.log(`[saveMultipleSites] ✅ Todos los sitios guardados (${savedSites.length} total)`);

        return {
            success: true,
            sitesConnected: savedSites.length,
            sites: savedSites
        };
    } catch (error) {
        console.error('[saveMultipleSites] ❌ Error:', error);
        throw new Error('Failed to save Jira sites');
    }
}

/**
 * Obtiene un access token válido (renovándolo si expiró)
 * Incluye lock para evitar race conditions cuando múltiples requests
 * intentan refrescar el mismo token simultáneamente.
 * @param {Object} integration - IntegrationConfig del usuario
 * @returns {Promise<string>} Access token válido
 */
export async function getValidAccessToken(integration) {
    const userId = integration.user_id;
    const siteId = integration.site_id || 'default';
    const lockKey = `${userId}:${siteId}`;

    // Si ya hay un refresh en progreso para este usuario/sitio, esperar
    if (refreshLocks.has(lockKey)) {
        console.log(`⏳ Esperando refresh en progreso para ${lockKey}...`);
        try {
            await refreshLocks.get(lockKey);
            // Recargar la integración con el token actualizado
            await integration.reload();

            // Verificar si el refresh fue exitoso o falló
            if (integration.status === 'inactive') {
                console.error(`❌ Refresh falló - integración marcada como inactive`);
                const permanentError = new Error('Authentication expired. Please reconnect your Jira account.');
                permanentError.isPermanent = true;
                permanentError.code = 'JIRA_TOKEN_REVOKED';
                throw permanentError;
            }

            console.log(`✅ Refresh completado por otro proceso, usando token actualizado`);
            return decrypt(integration.config.access_token);
        } catch (waitError) {
            // Error al esperar el lock
            console.warn(`⚠️ Error esperando lock:`, waitError.message);
            if (waitError.isPermanent) {
                throw waitError;
            }
            // Continuar e intentar refrescar nosotros mismos
        }
    }

    const config = integration.config;
    const expiresAt = new Date(config.expires_at);
    const fiveMinutes = 5 * 60 * 1000;

    // Si el token todavía es válido (con 5 min de margen)
    if (Date.now() < expiresAt.getTime() - fiveMinutes) {
        return decrypt(config.access_token);
    }

    // Token expirado, crear lock y refrescar
    let resolveLock, rejectLock;
    const lockPromise = new Promise((resolve, reject) => {
        resolveLock = resolve;
        rejectLock = reject;
    });
    refreshLocks.set(lockKey, lockPromise);

    try {
        console.log(`♻️  Renovando access token para usuario ${userId} (sitio: ${config.site_name || config.domain})`);

        const newTokens = await refreshAccessToken(config.refresh_token);

        // Actualizar en BD con nuevo timestamp de refresh
        const newExpiresAt = new Date(Date.now() + newTokens.expires_in * 1000);
        config.access_token = encrypt(newTokens.access_token);
        config.refresh_token = encrypt(newTokens.refresh_token);
        config.expires_at = newExpiresAt.toISOString();
        config.last_token_refresh = new Date().toISOString();

        await integration.update({
            config,
            status: 'active',
            last_sync_at: new Date(),
            error_message: null // Limpiar errores previos
        });

        console.log(`✅ Token refrescado exitosamente para usuario ${userId}`);

        resolveLock(); // Notificar a otros requests que el refresh terminó
        return newTokens.access_token;

    } catch (error) {
        console.log(`🔴 DEBUG: catch de getValidAccessToken ejecutado. Error: ${error.name} - ${error.message}`);

        // Notificar a otros requests que el refresh falló
        // Usamos resolveLock en lugar de rejectLock para evitar unhandled rejections en Node.js v25
        // Los otros procesos verificarán el status de la integración
        try {
            resolveLock();
        } catch (lockError) {
            console.error('Error resolviendo lock:', lockError.message);
        }

        // Distinguir entre errores permanentes y temporales
        if (error.isPermanent || error.name === 'RefreshTokenRevokedError' || error.name === 'OAuthConfigError') {

            // ANTES de marcar como permanente, verificar si otro proceso ya refrescó
            if (error.name === 'RefreshTokenRevokedError') {
                const oldRefreshToken = config.refresh_token;
                await integration.reload();
                const newRefreshToken = integration.config.refresh_token;

                // Si el refresh_token cambió, otro proceso ya refrescó exitosamente
                if (oldRefreshToken !== newRefreshToken) {
                    console.log(`🔄 [getValidAccessToken] Otro proceso ya refrescó el token, usando el nuevo...`);
                    return decrypt(integration.config.access_token);
                }
            }

            // ERROR PERMANENTE: Refresh token realmente revocado o config inválida
            console.error(`❌ [PERMANENTE] Error al refrescar token para usuario ${userId}:`, error.message);

            try {
                await integration.update({
                    status: 'inactive',
                    error_message: error.name === 'RefreshTokenRevokedError'
                        ? 'Refresh token revocado. Por favor reconecta este sitio.'
                        : 'Configuración OAuth inválida. Contacta soporte.'
                });
            } catch (updateError) {
                console.error('Error actualizando status de integración:', updateError.message);
            }

            const permanentError = new Error('Authentication expired. Please reconnect your Jira account.');
            permanentError.isPermanent = true;
            permanentError.code = 'JIRA_TOKEN_REVOKED';
            throw permanentError;
        } else {
            // ERROR TEMPORAL: Verificar si el token viejo aún sirve
            console.warn(`⚠️  [TEMPORAL] Error al refrescar token para usuario ${userId}:`, error.message);

            // Si el token ya expiró, no tiene sentido retornarlo
            if (Date.now() >= expiresAt.getTime()) {
                console.error(`❌ Token expirado y no se pudo refrescar`);
                const expiredError = new Error('Token expired and refresh failed. Please try again or reconnect.');
                expiredError.isPermanent = false;
                throw expiredError;
            }

            // Token aún válido (dentro del margen de 5 min), usarlo
            console.warn(`⚠️  Usando token existente (aún válido por ${Math.round((expiresAt.getTime() - Date.now()) / 1000)}s)`);
            return decrypt(integration.config.access_token);
        }
    } finally {
        // Siempre limpiar el lock
        refreshLocks.delete(lockKey);
    }
}
