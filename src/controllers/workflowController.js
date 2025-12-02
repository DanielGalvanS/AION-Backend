import axios from 'axios';
import { IntegrationConfig, OptimalFlow } from '../models/index.js';
import * as jiraOAuthService from '../services/jiraOAuthService.js';

const JIRA_MCP_URL = process.env.JIRA_MCP_URL || 'http://localhost:8001';

/**
 * Helper: Obtiene credenciales de Jira respetando el sitio seleccionado (X-Jira-Site-Id)
 */
async function getJiraCredentials(req) {
    const userId = req.appUser?.id || req.user?.id;
    const requestedSiteId = req.query.siteId || req.headers['x-jira-site-id'];

    console.log(`[getJiraCredentials] userId=${userId}, requestedSiteId=${requestedSiteId}, header=${req.headers['x-jira-site-id']}, query=${req.query.siteId}`);

    const whereClause = {
        user_id: userId,
        integration_type: 'jira',
        status: 'active'
    };

    // Si hay un siteId específico, usarlo
    if (requestedSiteId) {
        whereClause.id = requestedSiteId;
    }

    const jiraIntegration = await IntegrationConfig.findOne({
        where: whereClause,
        order: [
            ['is_default', 'DESC'],
            ['created_at', 'DESC']
        ]
    });

    if (!jiraIntegration) {
        return { error: 'No tienes Jira conectado. Conecta tu cuenta en Configuración → Integraciones.' };
    }

    const accessToken = await jiraOAuthService.getValidAccessToken(jiraIntegration);
    const cloudId = jiraIntegration.config.site_id;
    const siteName = jiraIntegration.config.site_name;

    return { accessToken, cloudId, siteName, integration: jiraIntegration };
}

/**
 * GET /api/jira/workflow/analysis
 * Analiza el workflow de un proyecto/sprint en Jira via MCP
 */
export async function getWorkflowAnalysis(req, res) {
    try {
        const { projectKey, sprintId, includeSuggestions = 'true' } = req.query;
        const userId = req.appUser?.id || req.user?.id;

        // Validar parámetros
        if (!projectKey) {
            return res.status(400).json({
                ok: false,
                error: 'projectKey es requerido'
            });
        }

        if (!userId) {
            return res.status(401).json({
                ok: false,
                error: 'Usuario no autenticado'
            });
        }

        // Obtener credenciales de Jira (respeta X-Jira-Site-Id)
        let credentials;
        try {
            credentials = await getJiraCredentials(req);
            if (credentials.error) {
                return res.status(400).json({ ok: false, error: credentials.error });
            }
        } catch (jiraError) {
            console.error('[Workflow] Error obteniendo credenciales de Jira:', jiraError.message);
            return res.status(401).json({
                ok: false,
                error: 'Error de autenticación con Jira. Reconecta tu cuenta.'
            });
        }

        const { accessToken, cloudId, siteName } = credentials;
        console.log(`[Workflow] Analizando: project=${projectKey}, sprint=${sprintId || 'all'}, user=${userId}, site=${siteName}`)

        // Llamar al MCP
        const response = await axios.post(`${JIRA_MCP_URL}/analyze`, {
            access_token: accessToken,
            cloud_id: cloudId,
            project_key: projectKey,
            sprint_id: sprintId || null,
            include_suggestions: includeSuggestions === 'true'
        }, {
            timeout: 120000  // 2 minutos
        });

        const result = response.data;

        if (!result.ok) {
            return res.status(400).json(result);
        }

        // Agregar info del sprint si se proporcionó
        if (sprintId) {
            result.sprint = {
                id: sprintId,
                name: `Sprint ${sprintId}`
            };
        }

        console.log(`[Workflow] Análisis completado: ${result.meta?.issuesAnalyzed || 0} issues analizados`);

        res.json(result);

    } catch (error) {
        console.error('[Workflow] Error:', error.message);

        // Error de conexión con el MCP
        if (error.code === 'ECONNREFUSED') {
            return res.status(503).json({
                ok: false,
                error: 'Servicio de análisis no disponible. Intenta de nuevo.'
            });
        }

        res.status(500).json({
            ok: false,
            error: 'Error al analizar workflow',
            details: error.message
        });
    }
}

/**
 * GET /api/jira/workflow/optimal-flow
 * Obtiene el flujo óptimo guardado para un proyecto
 */
export async function getOptimalFlow(req, res) {
    try {
        const { projectKey } = req.query;

        if (!projectKey) {
            return res.status(400).json({
                ok: false,
                error: 'projectKey es requerido'
            });
        }

        const optimalFlow = await OptimalFlow.findOne({
            where: { project_key: projectKey }
        });

        if (!optimalFlow) {
            return res.json({
                ok: true,
                optimalFlow: null
            });
        }

        res.json({
            ok: true,
            optimalFlow: {
                id: optimalFlow.id,
                projectKey: optimalFlow.project_key,
                name: optimalFlow.name,
                states: optimalFlow.states,
                targetMetrics: optimalFlow.target_metrics,
                createdBy: optimalFlow.created_by,
                createdAt: optimalFlow.created_at,
                updatedAt: optimalFlow.updated_at
            }
        });

    } catch (error) {
        console.error('[OptimalFlow] Error:', error.message);
        res.status(500).json({
            ok: false,
            error: 'Error al obtener flujo óptimo',
            details: error.message
        });
    }
}

/**
 * POST /api/jira/workflow/optimal-flow
 * Guarda o actualiza el flujo óptimo de un proyecto
 */
export async function saveOptimalFlow(req, res) {
    try {
        const { projectKey, name, states, targetMetrics } = req.body;
        const userId = req.appUser?.id || req.user?.id;

        if (!projectKey || !states) {
            return res.status(400).json({
                ok: false,
                error: 'projectKey y states son requeridos'
            });
        }

        // Buscar si ya existe
        let optimalFlow = await OptimalFlow.findOne({
            where: { project_key: projectKey }
        });

        if (optimalFlow) {
            // Actualizar existente
            await optimalFlow.update({
                name: name || optimalFlow.name,
                states,
                target_metrics: targetMetrics,
                updated_at: new Date()
            });
        } else {
            // Crear nuevo
            optimalFlow = await OptimalFlow.create({
                project_key: projectKey,
                name: name || `Flujo Óptimo - ${projectKey}`,
                states,
                target_metrics: targetMetrics,
                created_by: userId,
                created_at: new Date(),
                updated_at: new Date()
            });
        }

        console.log(`[OptimalFlow] Guardado para proyecto ${projectKey}`);

        res.json({
            ok: true,
            optimalFlow: {
                id: optimalFlow.id,
                projectKey: optimalFlow.project_key,
                name: optimalFlow.name,
                states: optimalFlow.states,
                targetMetrics: optimalFlow.target_metrics,
                createdBy: optimalFlow.created_by,
                createdAt: optimalFlow.created_at,
                updatedAt: optimalFlow.updated_at
            }
        });

    } catch (error) {
        console.error('[OptimalFlow] Error guardando:', error.message);
        res.status(500).json({
            ok: false,
            error: 'Error al guardar flujo óptimo',
            details: error.message
        });
    }
}

/**
 * POST /api/jira/workflow/suggest-optimal
 * Genera una propuesta de flujo óptimo usando IA
 */
export async function suggestOptimalFlow(req, res) {
    try {
        const { projectKey } = req.body;
        const userId = req.appUser?.id || req.user?.id;

        if (!projectKey) {
            return res.status(400).json({
                ok: false,
                error: 'projectKey es requerido'
            });
        }

        // Obtener credenciales de Jira (respeta X-Jira-Site-Id)
        const credentials = await getJiraCredentials(req);
        if (credentials.error) {
            return res.status(400).json({ ok: false, error: credentials.error });
        }

        const { accessToken, cloudId, siteName } = credentials;
        console.log(`[SuggestOptimal] Generando propuesta para ${projectKey} en ${siteName}`);

        // Llamar al MCP para sugerir flujo óptimo
        const response = await axios.post(`${JIRA_MCP_URL}/suggest-optimal`, {
            access_token: accessToken,
            cloud_id: cloudId,
            project_key: projectKey
        }, {
            timeout: 120000
        });

        res.json(response.data);

    } catch (error) {
        console.error('[SuggestOptimal] Error:', error.message);

        if (error.code === 'ECONNREFUSED') {
            return res.status(503).json({
                ok: false,
                error: 'Servicio de análisis no disponible'
            });
        }

        res.status(500).json({
            ok: false,
            error: 'Error al generar propuesta',
            details: error.message
        });
    }
}

/**
 * GET /api/jira/workflow/compare-optimal
 * Compara el estado actual vs el flujo óptimo
 */
export async function compareOptimalFlow(req, res) {
    try {
        const { projectKey } = req.query;
        const userId = req.appUser?.id || req.user?.id;

        if (!projectKey) {
            return res.status(400).json({
                ok: false,
                error: 'projectKey es requerido'
            });
        }

        // Obtener flujo óptimo guardado
        const optimalFlow = await OptimalFlow.findOne({
            where: { project_key: projectKey }
        });

        if (!optimalFlow) {
            return res.status(404).json({
                ok: false,
                error: 'No hay flujo óptimo guardado para este proyecto'
            });
        }

        // Obtener credenciales de Jira (respeta X-Jira-Site-Id)
        const credentials = await getJiraCredentials(req);
        if (credentials.error) {
            return res.status(400).json({ ok: false, error: credentials.error });
        }

        const { accessToken, cloudId } = credentials;

        // Obtener análisis actual del MCP
        const analysisResponse = await axios.post(`${JIRA_MCP_URL}/analyze`, {
            access_token: accessToken,
            cloud_id: cloudId,
            project_key: projectKey,
            include_suggestions: false
        }, {
            timeout: 120000
        });

        const currentAnalysis = analysisResponse.data;

        if (!currentAnalysis.ok) {
            return res.status(400).json(currentAnalysis);
        }

        // Comparar actual vs óptimo
        const deviations = [];
        const optimalStates = optimalFlow.states || [];
        const currentNodes = currentAnalysis.workflow?.nodes || [];

        for (const optState of optimalStates) {
            const currentNode = currentNodes.find(n =>
                n.id === optState.id ||
                n.name.toLowerCase() === optState.name?.toLowerCase()
            );

            if (!currentNode) continue;

            // Verificar SLA
            if (optState.targetTimeHours && currentNode.avgTimeHours > optState.targetTimeHours) {
                const excess = currentNode.avgTimeHours - optState.targetTimeHours;
                const excessPercent = Math.round((excess / optState.targetTimeHours) * 100);

                deviations.push({
                    type: 'sla_breach',
                    stateId: optState.id,
                    stateName: optState.name || currentNode.name,
                    current: Math.round(currentNode.avgTimeHours * 10) / 10,
                    target: optState.targetTimeHours,
                    severity: excessPercent > 50 ? 'critical' : 'warning',
                    message: `${optState.name || currentNode.name} excede SLA por ${Math.round(excess)} horas (${excessPercent}%)`
                });
            }

            // Verificar WIP limit
            if (optState.wipLimit && currentNode.currentIssueCount > optState.wipLimit) {
                deviations.push({
                    type: 'wip_exceeded',
                    stateId: optState.id,
                    stateName: optState.name || currentNode.name,
                    current: currentNode.currentIssueCount,
                    limit: optState.wipLimit,
                    severity: 'critical',
                    message: `WIP en ${optState.name || currentNode.name} excede límite (${currentNode.currentIssueCount} vs ${optState.wipLimit})`
                });
            }
        }

        const criticalCount = deviations.filter(d => d.severity === 'critical').length;

        res.json({
            ok: true,
            current: {
                metrics: currentAnalysis.workflow?.metrics || {},
                stateMetrics: currentNodes.map(n => ({
                    id: n.id,
                    name: n.name,
                    avgTimeHours: n.avgTimeHours,
                    currentCount: n.currentIssueCount
                }))
            },
            optimal: {
                metrics: optimalFlow.target_metrics || {},
                states: optimalStates
            },
            deviations,
            summary: {
                totalDeviations: deviations.length,
                criticalDeviations: criticalCount,
                onTrack: deviations.length === 0
            }
        });

    } catch (error) {
        console.error('[CompareOptimal] Error:', error.message);

        if (error.code === 'ECONNREFUSED') {
            return res.status(503).json({
                ok: false,
                error: 'Servicio de análisis no disponible'
            });
        }

        res.status(500).json({
            ok: false,
            error: 'Error al comparar workflows',
            details: error.message
        });
    }
}

/**
 * POST /api/jira/workflow/execute-action
 * Ejecuta una acción automatizada de una sugerencia
 */
export async function executeAction(req, res) {
    try {
        const { action } = req.body;
        const userId = req.appUser?.id || req.user?.id;

        if (!action || !action.tool) {
            return res.status(400).json({
                ok: false,
                error: 'action.tool es requerido'
            });
        }

        if (!userId) {
            return res.status(401).json({
                ok: false,
                error: 'Usuario no autenticado'
            });
        }

        // Obtener credenciales de Jira (respeta X-Jira-Site-Id)
        const credentials = await getJiraCredentials(req);
        if (credentials.error) {
            return res.status(400).json({ ok: false, error: credentials.error });
        }

        const { accessToken, cloudId, siteName } = credentials;
        console.log(`[ExecuteAction] Ejecutando: tool=${action.tool}, user=${userId}, site=${siteName}`);

        // Llamar al MCP para ejecutar la acción
        const response = await axios.post(`${JIRA_MCP_URL}/execute-action`, {
            access_token: accessToken,
            cloud_id: cloudId,
            action: {
                tool: action.tool,
                params: action.params || {}
            }
        }, {
            timeout: 60000  // 1 minuto
        });

        const result = response.data;

        console.log(`[ExecuteAction] Resultado: ok=${result.ok}`);

        res.json(result);

    } catch (error) {
        console.error('[ExecuteAction] Error:', error.message);

        if (error.code === 'ECONNREFUSED') {
            return res.status(503).json({
                ok: false,
                error: 'Servicio de ejecución no disponible. Intenta de nuevo.'
            });
        }

        // Si MCP respondió con error
        if (error.response?.data) {
            return res.status(error.response.status || 400).json(error.response.data);
        }

        res.status(500).json({
            ok: false,
            error: 'Error al ejecutar acción',
            details: error.message
        });
    }
}
