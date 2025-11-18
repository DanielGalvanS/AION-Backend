import { queryLogsTool } from "../mcp/tools/logs.js";

const toolRegistry = {
    [queryLogsTool.name]: queryLogsTool
};

export function listAvailableMcpTools() {
    return Object.values(toolRegistry).map((tool) => ({
        name: tool.name,
        title: tool.config?.title,
        description: tool.config?.description
    }));
}

export async function runMcpTool(toolName, args = {}) {
    const tool = toolRegistry[toolName];

    if (!tool) {
        throw new Error(`Tool MCP desconocida: ${toolName}`);
    }

    return tool.handler(args);
}


