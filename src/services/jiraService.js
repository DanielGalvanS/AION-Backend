import axios from 'axios';

const JIRA_HOST = process.env.JIRA_HOST;
const JIRA_EMAIL = process.env.JIRA_EMAIL;
const JIRA_API_TOKEN = process.env.JIRA_API_TOKEN;
const JIRA_API_VERSION = process.env.JIRA_API_VERSION || '3';

// Verificar configuración
if (!JIRA_HOST || !JIRA_EMAIL || !JIRA_API_TOKEN) {
    console.warn('⚠️  Jira no configurado. Define JIRA_HOST, JIRA_EMAIL y JIRA_API_TOKEN en .env');
}

// Cliente autenticado de Jira
const jiraClient = axios.create({
    baseURL: `${JIRA_HOST}/rest/api/${JIRA_API_VERSION}`,
    auth: {
        username: JIRA_EMAIL,
        password: JIRA_API_TOKEN
    },
    headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
    },
    timeout: 10000 // 10 segundos
});

/**
 * Test de conexión con Jira
 */
export async function testConnection(client = jiraClient) {
    try {
        const response = await client.get('/myself');
        return {
            success: true,
            user: {
                accountId: response.data.accountId,
                email: response.data.emailAddress,
                displayName: response.data.displayName
            }
        };
    } catch (error) {
        console.error('Error testing Jira connection:', error.message);
        throw new Error(`No se pudo conectar a Jira: ${error.message}`);
    }
}

/**
 * Lista todos los proyectos disponibles
 */
export async function listProjects(client = jiraClient) {
    try {
        const response = await client.get('/project', {
            params: {
                expand: 'description,lead'
            }
        });

        return response.data.map(project => ({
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
    } catch (error) {
        console.error('Error listing projects:', error.message);
        throw new Error(`Error al listar proyectos: ${error.message}`);
    }
}

/**
 * Obtiene información de un proyecto específico
 */
export async function getProject(projectKey, client = jiraClient) {
    try {
        const response = await client.get(`/project/${projectKey}`, {
            params: {
                expand: 'description,lead,issueTypes'
            }
        });

        return {
            id: response.data.id,
            key: response.data.key,
            name: response.data.name,
            description: response.data.description || null,
            projectTypeKey: response.data.projectTypeKey,
            lead: {
                accountId: response.data.lead.accountId,
                displayName: response.data.lead.displayName
            },
            issueTypes: response.data.issueTypes.map(it => ({
                id: it.id,
                name: it.name,
                description: it.description
            }))
        };
    } catch (error) {
        if (error.response?.status === 404) {
            throw new Error(`Proyecto ${projectKey} no encontrado`);
        }
        console.error('Error getting project:', error.message);
        throw new Error(`Error al obtener proyecto: ${error.message}`);
    }
}

/**
 * Busca issues usando JQL (Jira Query Language)
 * @param {string} jql - Query en formato JQL
 * @param {array} fields - Campos a retornar (vacío = todos)
 * @param {number} maxResults - Máximo de resultados
 * @param {number} startAt - Paginación offset
 * @param {object} client - Cliente de Jira
 */
export async function searchIssues(jql, fields = [], maxResults = 50, startAt = 0, client = jiraClient) {
    try {
        // Si no hay JQL, buscar todos ordenados por creación
        const finalJql = jql || 'order by created DESC';

        console.log('Searching with JQL:', finalJql);

        // Campos por defecto si no se especifican
        const defaultFields = [
            'summary',
            'status',
            'priority',
            'assignee',
            'reporter',
            'created',
            'updated',
            'issuetype',
            'description'
        ];

        // Endpoint /search/jql (nuevo) - NO soporta startAt
        const body = {
            jql: finalJql,
            maxResults: Math.min(maxResults, 100),
            fields: fields.length > 0 ? fields : defaultFields
        };

        console.log('Search request body:', JSON.stringify(body, null, 2));

        const response = await client.post('/search/jql', body);

        return {
            total: response.data.total,
            startAt: response.data.startAt,
            maxResults: response.data.maxResults,
            issues: response.data.issues.map(issue => ({
                id: issue.id,
                key: issue.key,
                self: issue.self,
                fields: issue.fields
            }))
        };
    } catch (error) {
        console.error('Error searching issues:', error.message);
        console.error('Status code:', error.response?.status);
        console.error('Response data:', JSON.stringify(error.response?.data, null, 2));
        console.error('Request URL:', error.config?.url);
        console.error('Request body:', error.config?.data);
        throw new Error(`Error al buscar issues: ${error.message}`);
    }
}

/**
 * Busca issues con changelog expandido para análisis de workflow
 * @param {string} projectKey - Key del proyecto
 * @param {object} options - Opciones de búsqueda
 */
export async function searchIssuesWithChangelog(projectKey, options = {}, client = jiraClient) {
    try {
        const {
            sprintId = null,
            maxResults = 1000,
            startAt = 0
        } = options;

        // Construir JQL
        let jql = `project = ${projectKey}`;
        if (sprintId) {
            jql += ` AND sprint = ${sprintId}`;
        }
        jql += ' ORDER BY created DESC';

        console.log('Searching issues with changelog:', jql);

        // Endpoint /search/jql (nuevo) - NO soporta startAt
        const body = {
            jql,
            maxResults: Math.min(maxResults, 100),
            expand: 'changelog',  // String, no array
            fields: [
                'summary',
                'status',
                'priority',
                'assignee',
                'created',
                'updated',
                'issuetype',
                'resolutiondate'
            ]
        };

        const response = await client.post('/search/jql', body);

        return {
            total: response.data.total,
            startAt: response.data.startAt,
            maxResults: response.data.maxResults,
            issues: response.data.issues.map(issue => ({
                id: issue.id,
                key: issue.key,
                fields: issue.fields,
                changelog: issue.changelog  // ✅ Incluir changelog
            }))
        };
    } catch (error) {
        console.error('Error searching issues with changelog:', error.message);
        console.error('Response:', error.response?.data);
        throw new Error(`Error al buscar issues con changelog: ${error.message}`);
    }
}

/**
 * Obtiene un issue específico por su key
 */
export async function getIssue(issueKey, client = jiraClient) {
    try {
        const response = await client.get(`/issue/${issueKey}`);

        return {
            id: response.data.id,
            key: response.data.key,
            self: response.data.self,
            fields: response.data.fields
        };
    } catch (error) {
        if (error.response?.status === 404) {
            throw new Error(`Issue ${issueKey} no encontrado`);
        }
        console.error('Error getting issue:', error.message);
        throw new Error(`Error al obtener issue: ${error.message}`);
    }
}

/**
 * Crea un nuevo issue en Jira
 * @param {object} issueData - Datos del issue según formato Jira
 * 
 * 
 * Ejemplo de issueData:
 * {
 *   fields: {
 *     project: { key: "OPS" },
 *     summary: "Título del issue",
 *     description: { ... formato ADF ... },
 *     issuetype: { name: "Task" },
 *     priority: { name: "High" },
 *     assignee: { accountId: "..." },
 *     labels: ["auto-generated", "critical-log", "log-35053"]
 *   }
 * }
 */
export async function createIssue(issueData, client = jiraClient) {
    try {
        console.log('📤 Creating issue with data:', JSON.stringify(issueData, null, 2));
        
        const response = await client.post('/issue', issueData);

        console.log('✅ Issue created successfully:', response.data.key);

        return {
            id: response.data.id,
            key: response.data.key,
            self: response.data.self
        };
    } catch (error) {
        console.error('❌ Error creating issue:', error.response?.data || error.message);
        const errorMessage = error.response?.data?.errors
            ? JSON.stringify(error.response.data.errors)
            : error.message;
        throw new Error(`Error al crear issue: ${errorMessage}`);
    }
}

/**
 * Actualiza un issue existente
 * @param {string} issueKey - Key del issue (ej: PROJ-123)
 * @param {object} updateData - Datos a actualizar en formato Jira
 */
export async function updateIssue(issueKey, updateData, client = jiraClient) {
    try {
        await client.put(`/issue/${issueKey}`, updateData);
        return { success: true, key: issueKey };
    } catch (error) {
        console.error('Error updating issue:', error.response?.data || error.message);
        const errorMessage = error.response?.data?.errors
            ? JSON.stringify(error.response.data.errors)
            : error.message;
        throw new Error(`Error al actualizar issue: ${errorMessage}`);
    }
}

/**
 * Agrega un comentario a un issue
 */
export async function addComment(issueKey, comment, client = jiraClient) {
    try {
        // Jira Cloud API requiere formato ADF (Atlassian Document Format)
        const adfComment = {
            type: "doc",
            version: 1,
            content: [
                {
                    type: "paragraph",
                    content: [
                        {
                            type: "text",
                            text: comment
                        }
                    ]
                }
            ]
        };

        const response = await client.post(`/issue/${issueKey}/comment`, {
            body: adfComment
        });

        return {
            id: response.data.id,
            created: response.data.created,
            author: response.data.author.displayName
        };
    } catch (error) {
        console.error('Error adding comment:', error.message);
        throw new Error(`Error al agregar comentario: ${error.message}`);
    }
}

/**
 * Obtiene tipos de issue disponibles para un proyecto
 */
export async function getIssueTypes(projectKey, client = jiraClient) {
    try {
        const project = await getProject(projectKey, client);
        return project.issueTypes;
    } catch (error) {
        throw error;
    }
}

/**
 * Obtiene todos los statuses disponibles
 */
export async function getStatuses(client = jiraClient) {
    try {
        const response = await client.get('/status');
        return response.data.map(status => ({
            id: status.id,
            name: status.name,
            description: status.description,
            category: status.statusCategory.name
        }));
    } catch (error) {
        console.error('Error getting statuses:', error.message);
        throw new Error(`Error al obtener statuses: ${error.message}`);
    }
}

/**
 * Obtiene todas las prioridades disponibles
 */
export async function getPriorities(client = jiraClient) {
    try {
        const response = await client.get('/priority');
        return response.data.map(priority => ({
            id: priority.id,
            name: priority.name,
            description: priority.description
        }));
    } catch (error) {
        console.error('Error getting priorities:', error.message);
        throw new Error(`Error al obtener prioridades: ${error.message}`);
    }
}

/**
 * Obtiene usuarios que pueden ser asignados a un proyecto
 */
export async function getAssignableUsers(projectKey, query = '', client = jiraClient) {
    try {
        const response = await client.get('/user/assignable/search', {
            params: {
                project: projectKey,
                query,
                maxResults: 50
            }
        });

        return response.data.map(user => ({
            accountId: user.accountId,
            displayName: user.displayName,
            emailAddress: user.emailAddress,
            active: user.active
        }));
    } catch (error) {
        console.error('Error getting assignable users:', error.message);
        throw new Error(`Error al obtener usuarios: ${error.message}`);
    }
}