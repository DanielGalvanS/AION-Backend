import * as jiraService from '../services/jiraService.js';

export async function testConnection(req, res) {
    try {
        const response = await req.jiraClient.get('/myself');

        res.json({
            message: 'Conexión exitosa con Jira',
            success: true,
            source: req.jiraSource,
            user: {
                accountId: response.data.accountId,
                email: response.data.emailAddress,
                displayName: response.data.displayName
            }
        });
    } catch (error) {
        res.status(500).json({
            message: 'Error al conectar con Jira',
            error: error.message
        });
    }
}

export async function listProjects(req, res) {
    try {
        const response = await req.jiraClient.get('/project', {
            params: { expand: 'description,lead' }
        });

        const projects = response.data.map(p => ({
            id: p.id,
            key: p.key,
            name: p.name,
            description: p.description || null,
            projectTypeKey: p.projectTypeKey,
            lead: p.lead ? {
                accountId: p.lead.accountId,
                displayName: p.lead.displayName
            } : null
        }));

        res.json({ projects, source: req.jiraSource });
    } catch (error) {
        res.status(500).json({
            message: 'Error al listar proyectos',
            error: error.message
        });
    }
}

export async function getProject(req, res) {
    try {
        const project = await jiraService.getProject(req.params.key, req.jiraClient);
        res.json({ project });
    } catch (error) {
        res.status(error.message.includes('no encontrado') ? 404 : 500).json({
            message: 'Error al obtener proyecto',
            error: error.message
        });
    }
}

export async function searchIssues(req, res) {
    try {
        const {
            jql,
            projectKey,
            status,
            assignee,
            issueType,
            priority,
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
            if (priority) conditions.push(`priority = "${priority}"`);

            finalJql = conditions.length > 0
                ? conditions.join(" AND ")
                : "ORDER BY created DESC";
        }

        const result = await jiraService.searchIssues(
            finalJql,
            [],
            parseInt(maxResults),
            parseInt(startAt),
            req.jiraClient
        );

        res.json(result);
    } catch (error) {
        res.status(500).json({
            message: "Error al buscar issues",
            error: error.message,
            jiraError: error.response?.data || null
        });
    }
}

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
        res.status(500).json({
            message: 'Error al ejecutar JQL',
            error: error.message
        });
    }
}

export async function getIssue(req, res) {
    try {
        const issue = await jiraService.getIssue(req.params.key, req.jiraClient);
        res.json({ issue });
    } catch (error) {
        res.status(error.message.includes('no encontrado') ? 404 : 500).json({
            message: 'Error al obtener issue',
            error: error.message
        });
    }
}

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
            message: `Issue ${result.key} creado`,
            issue: result
        });
    } catch (error) {
        res.status(500).json({
            message: 'Error al crear issue',
            error: error.message
        });
    }
}

export async function updateIssue(req, res) {
    try {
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

        const result = await jiraService.updateIssue(req.params.key, updateData, req.jiraClient);

        res.json({
            message: `Issue ${req.params.key} actualizado`,
            ...result
        });
    } catch (error) {
        res.status(500).json({
            message: 'Error al actualizar issue',
            error: error.message
        });
    }
}

export async function addComment(req, res) {
    try {
        const result = await jiraService.addComment(
            req.params.key,
            req.body.comment,
            req.jiraClient
        );

        res.status(201).json({
            message: 'Comentario agregado',
            comment: result
        });
    } catch (error) {
        res.status(500).json({
            message: 'Error al agregar comentario',
            error: error.message
        });
    }
}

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
        res.status(500).json({
            message: 'Error al obtener metadata',
            error: error.message
        });
    }
}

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
        res.status(500).json({
            message: 'Error al obtener usuarios',
            error: error.message
        });
    }
}

export async function getIssueTransitions(req, res) {
    try {
        const response = await req.jiraClient.get(`/issue/${req.params.key}/transitions`);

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
            issueKey: req.params.key,
            transitions,
            totalTransitions: transitions.length
        });
    } catch (error) {
        res.status(error.response?.status === 404 ? 404 : 500).json({
            message:
                error.response?.status === 404
                    ? `Issue ${req.params.key} no encontrado`
                    : 'Error al obtener transiciones',
            error: error.message
        });
    }
}

export async function transitionIssue(req, res) {
    try {
        const { key } = req.params;
        const { transitionId } = req.body;

        await req.jiraClient.post(`/issue/${key}/transitions`, {
            transition: { id: transitionId }
        });

        const updated = await req.jiraClient.get(`/issue/${key}`, {
            params: { fields: 'status,summary' }
        });

        res.json({
            success: true,
            message: `Issue ${key} transicionado`,
            issue: {
                key: updated.data.key,
                summary: updated.data.fields.summary,
                status: updated.data.fields.status
            }
        });
    } catch (error) {
        res.status(500).json({
            message: 'Error al ejecutar transición',
            error: error.message
        });
    }
}
