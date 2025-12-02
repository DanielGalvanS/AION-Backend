import axios from "axios";

const JIRA_HOST = process.env.JIRA_HOST;
const JIRA_EMAIL = process.env.JIRA_EMAIL;
const JIRA_API_TOKEN = process.env.JIRA_API_TOKEN;
const JIRA_API_VERSION = process.env.JIRA_API_VERSION || "3";

if (!JIRA_HOST || !JIRA_EMAIL || !JIRA_API_TOKEN) {
    console.warn("⚠️ Jira no configurado en .env");
}

const jiraClient = axios.create({
    baseURL: `${JIRA_HOST}/rest/api/${JIRA_API_VERSION}`,
    auth: { username: JIRA_EMAIL, password: JIRA_API_TOKEN },
    headers: {
        Accept: "application/json",
        "Content-Type": "application/json"
    },
    timeout: 10000
});

/* CONEXIÓN */

async function testConnection(client = jiraClient) {
    const res = await client.get("/myself");
    client.__jiraUser = {
        accountId: res.data.accountId,
        email: res.data.emailAddress,
        displayName: res.data.displayName
    };
    return { success: true, user: client.__jiraUser };
}

/* PROYECTOS */

async function listProjects(client = jiraClient) {
    const res = await client.get("/project", { params: { expand: "description,lead" } });
    return res.data.map(p => ({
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
}

async function getProject(projectKey, client = jiraClient) {
    const res = await client.get(`/project/${projectKey}`, { params: { expand: "description,lead,issueTypes" } });
    return {
        id: res.data.id,
        key: res.data.key,
        name: res.data.name,
        description: res.data.description || null,
        projectTypeKey: res.data.projectTypeKey,
        lead: res.data.lead ? {
            accountId: res.data.lead.accountId,
            displayName: res.data.lead.displayName
        } : null,
        issueTypes: res.data.issueTypes?.map(it => ({
            id: it.id,
            name: it.name,
            description: it.description
        })) || []
    };
}

/*  SEARCH */

async function searchIssues(jql, fields = [], maxResults = 50, startAt = 0, client = jiraClient) {
    let finalJql = decodeURIComponent(jql || "").trim() || "ORDER BY created DESC";

    // labels = "xxx" → labels IN ("xxx")
    finalJql = finalJql.replace(/labels\s*=\s*"([^"]+)"/gi, (_, lbl) => `labels IN ("${lbl}")`);

    // assignee = currentUser()
    if (/assignee\s*=\s*currentUser\(\)/i.test(finalJql)) {
        const id = client.__jiraUser?.accountId || client.__jiraOAuthUser?.accountId;
        finalJql = id
            ? finalJql.replace(/assignee\s*=\s*currentUser\(\)/gi, `assignee = "${id}"`)
            : finalJql.replace(/assignee\s*=\s*currentUser\(\)/gi, "");
    }

    const defaultFields = [
        "summary",
        "status",
        "priority",
        "assignee",
        "reporter",
        "created",
        "updated",
        "issuetype",
        "description",
        "labels"
    ];

    const params = {
        jql: finalJql,
        maxResults,
        startAt,
        fields: fields.length ? fields.join(",") : defaultFields.join(",")
    };

    const res = await client.get("/search", { params });

    return {
        total: res.data.total,
        startAt: res.data.startAt,
        maxResults: res.data.maxResults,
        issues: res.data.issues
    };
}

async function searchIssuesWithChangelog(jql, maxResults = 50, startAt = 0, client = jiraClient) {
    let finalJql = jql || "ORDER BY created DESC";

    finalJql = finalJql.replace(/labels\s*=\s*"([^"]+)"/gi, (_, lbl) => `labels IN ("${lbl}")`);

    if (finalJql.includes("currentUser()")) {
        const id = client.__jiraUser?.accountId || client.__jiraOAuthUser?.accountId;
        if (id) finalJql = finalJql.replace("currentUser()", `"${id}"`);
    }

    const res = await client.get("/search", {
        params: { jql: finalJql, maxResults, startAt, expand: "changelog" }
    });

    return {
        total: res.data.total,
        issues: res.data.issues
    };
}

/* ISSUES */

async function getIssue(issueKey, client = jiraClient) {
    const res = await client.get(`/issue/${issueKey}`);
    return res.data;
}

async function createIssue(issueData, client = jiraClient) {
    const res = await client.post("/issue", issueData);
    return res.data;
}

async function updateIssue(issueKey, updateData, client = jiraClient) {
    await client.put(`/issue/${issueKey}`, updateData);
    return { success: true, key: issueKey };
}

async function addComment(issueKey, comment, client = jiraClient) {
    const res = await client.post(`/issue/${issueKey}/comment`, { body: comment });
    return {
        id: res.data.id,
        created: res.data.created,
        author: res.data.author.displayName
    };
}

/*  METADATA */

async function getIssueTypes(projectKey, client = jiraClient) {
    return (await getProject(projectKey, client)).issueTypes;
}

async function getStatuses(client = jiraClient) {
    const res = await client.get("/status");
    return res.data;
}

async function getPriorities(client = jiraClient) {
    const res = await client.get("/priority");
    return res.data;
}

async function getAssignableUsers(projectKey, query = "", client = jiraClient) {
    const res = await client.get("/user/assignable/search", {
        params: { project: projectKey, query, maxResults: 50 }
    });
    return res.data;
}

/* EXPORTS */

export default {
    testConnection,
    listProjects,
    getProject,
    searchIssues,
    searchIssuesWithChangelog,
    getIssue,
    createIssue,
    updateIssue,
    addComment,
    getIssueTypes,
    getStatuses,
    getPriorities,
    getAssignableUsers
};

export {
    testConnection,
    listProjects,
    getProject,
    searchIssues,
    searchIssuesWithChangelog,
    getIssue,
    createIssue,
    updateIssue,
    addComment,
    getIssueTypes,
    getStatuses,
    getPriorities,
    getAssignableUsers
};
