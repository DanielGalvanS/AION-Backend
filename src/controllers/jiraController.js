import * as jiraService from '../services/jiraService.js';

/**
 * GET /api/jira/test
 * Test de conexión con Jira
 */
export async function testConnection(req, res) {
    try {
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
        const response = await req.jiraClient.get('/project', {
            params: { expand: 'description,lead' }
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
 * Construye JQL correctamente y evita errores 500
 */
export async function searchIssues(req, res) {
    try {
        const {
            jql,
            projectKey,
            status,
            assignee,
            issueType,
            maxResults = 50,
            startAt = 0
        } = req.query;

        const jiraUser = req.jiraUser || null;

        let finalJql = jql;

        if (!finalJql) {
            const conditions = [];

            if (projectKey) conditions.push(`project = "${projectKey}"`);
            if (status) conditions.push(`status = "${status}"`);

            if (assignee) {
                if (assignee === "currentUser()") {
                    if (jiraUser?.accountId) {
                        conditions.push(`assignee = "${jiraUser.accountId}"`);
                    }
                } else if (assignee === "unassigned") {
                    conditions.push("assignee IS EMPTY");
                } else {
                    conditions.push(`assignee = "${assignee}"`);
                }
            }

            if (issueType) conditions.push(`type = "${issueType}"`);

            finalJql = conditions.length > 0
                ? conditions.join(" AND ")
                : "ORDER BY created DESC";
        }

        console.log("🔍 JQL Final:", finalJql);

        const result = await jiraService.searchIssues(
            finalJql,
            [],
            parseInt(maxResults),
            parseInt(startAt),
            req.jiraClient
        );

        res.json(result);
    } catch (error) {
        console.error("❌ Error searching issues:", error.message);
        console.error("📥 Response:", error.response?.data);

        res.status(500).json({
            message: "Error al buscar issues",
            error: error.message,
            jiraError: error.response?.data || null
        });
    }
}

/**
 * GET /api/jira/search
 * JQL directo
 */
export async function searchIssuesJQL(req, res) {
    try {
        const { jql, fields, maxResults = 50, startAt = 0 } = req.query;

        if (!jql) {
            return res.status(400).json({
                message: 'jql es requerido',
                error: 'VALIDATION_ERROR'
            });
        }

        const fieldsArray = fields ? fields.split(',').filter(f => f) : [];

        const result = await jiraService.searchIssues(
            jql,
            fieldsArray,
            parseInt(maxResults),
            parseInt(startAt),
            req.jiraClient
        );

        res.json(result);
    } catch (error) {
        console.error('Error searching with JQL:', error);
        res.status(500).json({
            message: 'Error al buscar con JQL',
            error: error.message
        });
    }
}

/**
 * GET /api/jira/issues/:key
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
 */
export async function createIssue(req, res) {
    try {
        const {
            projectKey,
            summary,
            description,
            issueType = 'Task',
            priority,
            assignee,
            labels = []
        } = req.body;

        if (!projectKey || !summary) {
            return res.status(400).json({
                message: 'projectKey y summary son requeridos',
                error: 'VALIDATION_ERROR'
            });
        }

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
                content: [{
                    type: 'paragraph',
                    content: [{ type: 'text', text: description }]
                }]
            };
        }

        if (priority) issueData.fields.priority = { name: priority };
        if (assignee) issueData.fields.assignee = { accountId: assignee };
        if (labels.length > 0) issueData.fields.labels = labels;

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
 */
export async function updateIssue(req, res) {
    try {
        const { key } = req.params;
        const { summary, description, priority, assignee } = req.body;

        const updateData = { fields: {} };

        if (summary) updateData.fields.summary = summary;

        if (description) {
            updateData.fields.description = {
                type: 'doc',
                version: 1,
                content: [{
                    type: 'paragraph',
                    content: [{ type: 'text', text: description }]
                }]
            };
        }

        if (priority) updateData.fields.priority = { name: priority };
        if (assignee !== undefined)
            updateData.fields.assignee = assignee ? { accountId: assignee } : null;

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
 */
export async function getIssueTransitions(req, res) {
    try {
        const { key } = req.params;

        console.log(`[getIssueTransitions] Obteniendo transiciones para issue: ${key}`);

        const response = await req.jiraClient.get(`/issue/${key}/transitions`);

        const transitions = response.data.transitions.map(t => ({
            id: t.id,
            name: t.name,
            to: {
                id: t.to.id,
                name: t.to.name,
                statusCategory: t.to.statusCategory.key,
                iconUrl: t.to.iconUrl
            },
            hasScreen: t.hasScreen || false
        }));

        res.json({
            issueKey: key,
            transitions,
            totalTransitions: transitions.length
        });
    } catch (error) {
        console.error(`[getIssueTransitions] Error:`, error.message);

        const status = error.response?.status === 404 ? 404 : 500;
        res.status(status).json({
            message: status === 404
                ? `Issue ${req.params.key} no encontrado`
                : 'Error al obtener transiciones',
            error: error.message
        });
    }
}

/**
 * POST /api/jira/issues/:key/transition
 */
export async function transitionIssue(req, res) {
    try {
        const { key } = req.params;
        const { transitionId } = req.body;

        if (!transitionId) {
            return res.status(400).json({
                message: 'transitionId es requerido',
                error: 'VALIDATION_ERROR'
            });
        }

        console.log(`[transitionIssue] Ejecutando transición ${transitionId} en issue ${key}`);

        await req.jiraClient.post(`/issue/${key}/transitions`, {
            transition: { id: transitionId }
        });

        const updated = await req.jiraClient.get(`/issue/${key}`, {
            params: { fields: 'status,summary' }
        });

        const newStatus = {
            id: updated.data.fields.status.id,
            name: updated.data.fields.status.name,
            statusCategory: updated.data.fields.status.statusCategory.key,
            iconUrl: updated.data.fields.status.iconUrl
        };

        res.json({
            success: true,
            message: `Issue ${key} actualizado exitosamente`,
            issue: {
                key: updated.data.key,
                summary: updated.data.fields.summary,
                status: newStatus
            }
        });
    } catch (error) {
        console.error(`[transitionIssue] Error:`, error.message);

        if (error.response?.status === 400) {
            return res.status(400).json({
                message: 'Transición inválida',
                error: error.response.data.errorMessages?.join(', ') || 'Transición no válida',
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
