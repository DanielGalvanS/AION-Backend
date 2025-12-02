import * as jiraService from '../services/jiraService.js';

/**
 * GET /api/jira/test
 * Test de conexión con Jira
 */
export async function testConnection(req, res) {
    try {
        // Usar cliente inyectado por middleware (usuario o global)
        const response = await req.jiraClient.get('/myself');

        res.json({
            message: '✅ Conexión exitosa con Jira',
            success: true,
            source: req.jiraSource, // 'user' o 'global'
            user: {
                accountId: response.data.accountId,
                email: response.data.emailAddress,
                displayName: response.data.displayName
            }
        });
    } catch (error) {
        console.error('Error testing Jira connection:', error);
        res.status(500).json({
            message: 'Error al conectar con Jira',
            error: error.message
        });
    }
}

/**
 * GET /api/jira/projects
 * Lista todos los proyectos
 */
export async function listProjects(req, res) {
    try {
        // Usar cliente inyectado por middleware
        const response = await req.jiraClient.get('/project', {
            params: {
                expand: 'description,lead'
            }
        });

        const projects = response.data.map(project => ({
            id: project.id,
            key: project.key,
            name: project.name,
            description: project.description || null,
            projectTypeKey: project.projectTypeKey,
            lead: {
                accountId: project.lead.accountId,
                displayName: project.lead.displayName
            }
        }));

        res.json({ projects, source: req.jiraSource });
    } catch (error) {
        console.error('Error listing projects:', error);
        res.status(500).json({
            message: 'Error al listar proyectos',
            error: error.message
        });
    }
}

/**
 * GET /api/jira/projects/:key
 * Obtiene información de un proyecto específico
 */
export async function getProject(req, res) {
    try {
        const { key } = req.params;
        const project = await jiraService.getProject(key, req.jiraClient);
        res.json({ project });
    } catch (error) {
        console.error('Error getting project:', error);
        const status = error.message.includes('no encontrado') ? 404 : 500;
        res.status(status).json({
            message: 'Error al obtener proyecto',
            error: error.message
        });
    }
}

/**
 * GET /api/jira/issues
 * Busca issues usando JQL - Replica exactamente la vista de Jira
 * Query params:
 * - jql: Query en formato JQL (opcional)
 * - projectKey: Filtrar por proyecto (opcional)
 * - sprintId: ID del sprint o "backlog" para issues sin sprint (opcional)
 *   - "backlog" o vacío: sprint is EMPTY (réplica del backlog de Jira)
 *   - número: sprint = {sprintId} (réplica del sprint de Jira)
 *   - "all": sin filtro de sprint (todos los issues)
 * - status: Filtrar por estado (opcional)
 * - assignee: Filtrar por asignado (opcional)
 * - issueType: Filtrar por tipo (opcional)
 * - maxResults: Límite de resultados (default: 50)
 * - startAt: Offset para paginación (default: 0)
 */
export async function searchIssues(req, res) {
    try {
        const {
            jql,
            projectKey,
            sprintId,
            status,
            assignee,
            issueType,
            maxResults = 50,
            startAt = 0
        } = req.query;

        // Construir JQL si no se proporciona directamente
        let finalJql = jql;
        if (!finalJql) {
            const conditions = [];
            if (projectKey) conditions.push(`project = ${projectKey}`);

            // Filtro de sprint para replicar Jira
            if (sprintId === 'backlog') {
                // Solo backlog: issues sin sprint
                conditions.push('sprint is EMPTY');
            } else if (sprintId && sprintId !== 'all') {
                // Sprint específico
                conditions.push(`sprint = ${sprintId}`);
            }
            // Si sprintId es 'all' o no se especifica, no agregar filtro (mostrar todos)

            if (status) conditions.push(`status = "${status}"`);
            if (assignee) {
                if (assignee === 'currentUser()') {
                    conditions.push('assignee = currentUser()');
                } else if (assignee === 'unassigned') {
                    conditions.push('assignee is EMPTY');
                } else {
                    conditions.push(`assignee = ${assignee}`);
                }
            }
            if (issueType) conditions.push(`type = "${issueType}"`);

            finalJql = conditions.length > 0
                ? conditions.join(' AND ') + ' ORDER BY rank ASC'
                : 'ORDER BY created DESC';
        }

        console.log('[searchIssues] JQL:', finalJql);

        const result = await jiraService.searchIssues(
            finalJql,
            [],
            parseInt(maxResults),
            parseInt(startAt),
            req.jiraClient
        );

        res.json(result);
    } catch (error) {
        console.error('Error searching issues:', error);
        res.status(500).json({
            message: 'Error al buscar issues',
            error: error.message
        });
    }
}

/**
 * GET /api/jira/issues/:key
 * Obtiene un issue específico
 */
export async function getIssue(req, res) {
    try {
        const { key } = req.params;
        const issue = await jiraService.getIssue(key, req.jiraClient);
        res.json({ issue });
    } catch (error) {
        console.error('Error getting issue:', error);
        const status = error.message.includes('no encontrado') ? 404 : 500;
        res.status(status).json({
            message: 'Error al obtener issue',
            error: error.message
        });
    }
}

/**
 * POST /api/jira/issues
 * Crea un nuevo issue
 * Body esperado:
 * {
 *   projectKey: "PROJ",
 *   summary: "Título del issue",
 *   description: "Descripción",
 *   issueType: "Task|Bug|Story",
 *   priority: "High|Medium|Low" (opcional),
 *   assignee: "accountId" (opcional)
 * }
 */
export async function createIssue(req, res) {
    try {
        const {
            projectKey,
            summary,
            description,
            issueType = 'Task',
            priority,
            assignee
        } = req.body;

        // Validaciones
        if (!projectKey || !summary) {
            return res.status(400).json({
                message: 'projectKey y summary son requeridos',
                error: 'VALIDATION_ERROR'
            });
        }

        // Construir objeto para Jira API
        const issueData = {
            fields: {
                project: { key: projectKey },
                summary,
                issuetype: { name: issueType }
            }
        };

        if (description) {
            issueData.fields.description = {
                type: 'doc',
                version: 1,
                content: [
                    {
                        type: 'paragraph',
                        content: [
                            {
                                type: 'text',
                                text: description
                            }
                        ]
                    }
                ]
            };
        }

        if (priority) {
            issueData.fields.priority = { name: priority };
        }

        if (assignee) {
            issueData.fields.assignee = { accountId: assignee };
        }

        const result = await jiraService.createIssue(issueData, req.jiraClient);

        res.status(201).json({
            message: `✅ Issue ${result.key} creado exitosamente`,
            issue: result
        });
    } catch (error) {
        console.error('Error creating issue:', error);
        res.status(500).json({
            message: 'Error al crear issue',
            error: error.message
        });
    }
}

/**
 * PUT /api/jira/issues/:key
 * Actualiza un issue existente
 * Body esperado:
 * {
 *   summary: "Nuevo título" (opcional),
 *   description: "Nueva descripción" (opcional),
 *   status: "In Progress" (opcional),
 *   priority: "High" (opcional),
 *   assignee: "accountId" (opcional)
 * }
 */
export async function updateIssue(req, res) {
    try {
        const { key } = req.params;
        const {
            summary,
            description,
            priority,
            assignee
        } = req.body;

        // Construir objeto de actualización
        const updateData = { fields: {} };

        if (summary) {
            updateData.fields.summary = summary;
        }

        if (description) {
            updateData.fields.description = {
                type: 'doc',
                version: 1,
                content: [
                    {
                        type: 'paragraph',
                        content: [
                            {
                                type: 'text',
                                text: description
                            }
                        ]
                    }
                ]
            };
        }

        if (priority) {
            updateData.fields.priority = { name: priority };
        }

        if (assignee !== undefined) {
            updateData.fields.assignee = assignee ? { accountId: assignee } : null;
        }

        const result = await jiraService.updateIssue(key, updateData, req.jiraClient);

        res.json({
            message: `✅ Issue ${key} actualizado exitosamente`,
            ...result
        });
    } catch (error) {
        console.error('Error updating issue:', error);
        res.status(500).json({
            message: 'Error al actualizar issue',
            error: error.message
        });
    }
}

/**
 * POST /api/jira/issues/:key/comment
 * Agrega un comentario a un issue
 */
export async function addComment(req, res) {
    try {
        const { key } = req.params;
        const { comment } = req.body;

        if (!comment) {
            return res.status(400).json({
                message: 'comment es requerido',
                error: 'VALIDATION_ERROR'
            });
        }

        const result = await jiraService.addComment(key, comment, req.jiraClient);

        res.status(201).json({
            message: '✅ Comentario agregado exitosamente',
            comment: result
        });
    } catch (error) {
        console.error('Error adding comment:', error);
        res.status(500).json({
            message: 'Error al agregar comentario',
            error: error.message
        });
    }
}

/**
 * GET /api/jira/metadata
 * Obtiene metadata útil (statuses, priorities, etc)
 * Query params:
 * - projectKey: Para obtener issue types del proyecto (opcional)
 */
export async function getMetadata(req, res) {
    try {
        const { projectKey } = req.query;

        const metadata = {
            statuses: await jiraService.getStatuses(req.jiraClient),
            priorities: await jiraService.getPriorities(req.jiraClient)
        };

        if (projectKey) {
            metadata.issueTypes = await jiraService.getIssueTypes(projectKey, req.jiraClient);
            metadata.assignableUsers = await jiraService.getAssignableUsers(projectKey, '', req.jiraClient);
        }

        res.json(metadata);
    } catch (error) {
        console.error('Error getting metadata:', error);
        res.status(500).json({
            message: 'Error al obtener metadata',
            error: error.message
        });
    }
}

/**
 * GET /api/jira/users/assignable
 * Obtiene usuarios asignables para un proyecto
 */
export async function getAssignableUsers(req, res) {
    try {
        const { projectKey, query = '' } = req.query;

        if (!projectKey) {
            return res.status(400).json({
                message: 'projectKey es requerido',
                error: 'VALIDATION_ERROR'
            });
        }

        const users = await jiraService.getAssignableUsers(projectKey, query, req.jiraClient);
        res.json({ users });
    } catch (error) {
        console.error('Error getting assignable users:', error);
        res.status(500).json({
            message: 'Error al obtener usuarios',
            error: error.message
        });
    }
}

/**
 * GET /api/jira/issues/:key/transitions
 * Obtiene las transiciones disponibles para un issue específico
 * Las transiciones dependen del workflow y estado actual del issue
 */
export async function getIssueTransitions(req, res) {
    try {
        const { key } = req.params;

        console.log(`[getIssueTransitions] Obteniendo transiciones para issue: ${key}`);

        // Llamar a Jira API para obtener transiciones disponibles
        const response = await req.jiraClient.get(`/issue/${key}/transitions`);

        // Formatear respuesta
        const transitions = response.data.transitions.map(transition => ({
            id: transition.id,
            name: transition.name,
            to: {
                id: transition.to.id,
                name: transition.to.name,
                statusCategory: transition.to.statusCategory.key,
                iconUrl: transition.to.iconUrl
            },
            hasScreen: transition.hasScreen || false
        }));

        console.log(`[getIssueTransitions] ${transitions.length} transiciones disponibles para ${key}`);

        res.json({
            issueKey: key,
            transitions,
            totalTransitions: transitions.length
        });
    } catch (error) {
        console.error(`[getIssueTransitions] Error obteniendo transiciones para ${req.params.key}:`, error.message);

        const status = error.response?.status === 404 ? 404 : 500;
        res.status(status).json({
            message: error.response?.status === 404
                ? `Issue ${req.params.key} no encontrado`
                : 'Error al obtener transiciones',
            error: error.message
        });
    }
}

/**
 * POST /api/jira/issues/:key/transition
 * Ejecuta una transición de workflow en un issue
 * Body esperado: { transitionId: "21" }
 */
export async function transitionIssue(req, res) {
    try {
        const { key } = req.params;
        const { transitionId } = req.body;

        // Validaciones
        if (!transitionId) {
            return res.status(400).json({
                message: 'transitionId es requerido',
                error: 'VALIDATION_ERROR'
            });
        }

        console.log(`[transitionIssue] Ejecutando transición ${transitionId} en issue ${key}`);

        // Ejecutar transición en Jira
        await req.jiraClient.post(`/issue/${key}/transitions`, {
            transition: {
                id: transitionId
            }
        });

        // Obtener el issue actualizado para devolver el nuevo estado
        const updatedIssue = await req.jiraClient.get(`/issue/${key}`, {
            params: {
                fields: 'status,summary'
            }
        });

        const newStatus = {
            id: updatedIssue.data.fields.status.id,
            name: updatedIssue.data.fields.status.name,
            statusCategory: updatedIssue.data.fields.status.statusCategory.key,
            iconUrl: updatedIssue.data.fields.status.iconUrl
        };

        console.log(`[transitionIssue] ✅ Issue ${key} transicionado a: ${newStatus.name}`);

        res.json({
            success: true,
            message: `Issue ${key} actualizado exitosamente`,
            issue: {
                key: updatedIssue.data.key,
                summary: updatedIssue.data.fields.summary,
                status: newStatus
            }
        });
    } catch (error) {
        console.error(`[transitionIssue] Error al transicionar issue ${req.params.key}:`, error.message);

        // Manejar errores específicos de Jira
        if (error.response?.status === 400) {
            const errorMessages = error.response.data.errorMessages || [];
            return res.status(400).json({
                message: 'Transición inválida',
                error: errorMessages.join(', ') || 'La transición no es válida para el estado actual del issue',
                details: error.response.data
            });
        }

        if (error.response?.status === 404) {
            return res.status(404).json({
                message: `Issue ${req.params.key} no encontrado`,
                error: 'NOT_FOUND'
            });
        }

        res.status(500).json({
            message: 'Error al ejecutar transición',
            error: error.message
        });
    }
}

// Agregar esta función:
export const searchIssuesJQL = async (req, res) => {
    const { jql, fields, maxResults = 50, startAt = 0 } = req.query;
    
    if (!jql) {
      return res.status(400).json({ error: 'JQL query is required' });
    }
  
    try {
      const issues = await jiraService.searchIssues(jql, fields, maxResults, startAt);
      return res.status(200).json(issues);
    } catch (err) {
      console.error('Error searching Jira issues with JQL:', err);
      return res.status(500).json({ 
        error: 'Failed to search Jira issues', 
        details: err.message 
      });
    }
  };