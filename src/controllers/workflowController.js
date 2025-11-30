import { searchIssuesWithChangelog } from '../services/jiraService.js';
import { analyzeWorkflow } from '../services/workflowAnalysisService.js';

/**
 * GET /api/jira/workflow/analysis
 * Analiza el workflow de un proyecto/sprint en Jira
 */
export async function getWorkflowAnalysis(req, res) {
    try {
        const { projectKey, sprintId } = req.query;

        // Validar parámetros
        if (!projectKey) {
            return res.status(400).json({
                error: 'projectKey es requerido'
            });
        }

        console.log(`Analizando workflow: projectKey=${projectKey}, sprintId=${sprintId || 'all'}`);

        // Obtener cliente Jira del middleware
        const jiraClient = req.jiraClient;

        // 1. Obtener issues con changelog de Jira
        const issuesData = await searchIssuesWithChangelog(
            projectKey,
            { sprintId },
            jiraClient
        );

        console.log(`Obtenidos ${issuesData.issues.length} issues de Jira`);

        if (issuesData.issues.length === 0) {
            return res.json({
                workflow: {
                    nodes: [],
                    edges: [],
                    metrics: {
                        totalIssues: 0,
                        completedIssues: 0,
                        avgCycleTime: 0,
                        completionRate: 0,
                        throughput: 0
                    }
                },
                suggestions: [],
                message: 'No se encontraron issues para analizar'
            });
        }

        // 2. Analizar workflow
        const workflowData = analyzeWorkflow(issuesData.issues);

        // 3. Por ahora, sugerencias vacías (luego vendrán del MCP)
        const suggestions = [];

        // 4. Construir respuesta
        const response = {
            sprint: sprintId ? {
                id: sprintId,
                name: `Sprint ${sprintId}`,
                isCurrent: true
            } : null,
            workflow: {
                nodes: workflowData.nodes,
                edges: workflowData.edges,
                metrics: workflowData.metrics
            },
            suggestions,
            meta: {
                totalIssues: workflowData.totalIssues,
                analyzedAt: new Date().toISOString()
            }
        };

        console.log(`Análisis completado: ${workflowData.nodes.length} estados, ${workflowData.edges.length} transiciones`);

        res.json(response);

    } catch (error) {
        console.error('Error in getWorkflowAnalysis:', error);
        res.status(500).json({
            error: 'Error al analizar workflow',
            details: error.message
        });
    }
}
