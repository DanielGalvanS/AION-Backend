import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const User = sequelize.define('users', {
    id: { type: DataTypes.UUID, primaryKey: true }, // auth.users.id
    display_name: { type: DataTypes.TEXT },
    avatar_url: { type: DataTypes.TEXT },
    role: { type: DataTypes.ENUM('admin', 'manager', 'user', 'viewer'), defaultValue: 'user' },
    active: { type: DataTypes.BOOLEAN, defaultValue: true },
    last_activity_at: { type: DataTypes.DATE },
    created_at: { type: DataTypes.DATE },
    updated_at: { type: DataTypes.DATE },
}, {
    tableName: 'users',
    timestamps: false,
});

export const Team = sequelize.define('team', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.TEXT, allowNull: false },
    description: { type: DataTypes.TEXT },
    active: { type: DataTypes.BOOLEAN, defaultValue: true },
    created_at: { type: DataTypes.DATE },
    updated_at: { type: DataTypes.DATE },
}, {
    tableName: 'team',
    timestamps: false,
});

export const UserTeam = sequelize.define('user_teams', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.UUID, allowNull: false },
    team_id: { type: DataTypes.INTEGER, allowNull: false },
    role: { type: DataTypes.TEXT, allowNull: false },
    assigned_metrics: { type: DataTypes.JSONB, defaultValue: [] },
    joined_at: { type: DataTypes.DATE },
    created_at: { type: DataTypes.DATE },
    updated_at: { type: DataTypes.DATE },
}, {
    tableName: 'user_teams',
    timestamps: false,
});

export const Log = sequelize.define('logs', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    partition_key: { type: DataTypes.STRING(50) },
    row_key: { type: DataTypes.STRING(100) },
    timestamp: { type: DataTypes.DATE },
    date: { type: DataTypes.DATEONLY },
    event_type: { type: DataTypes.STRING(100) },
    value: { type: DataTypes.DOUBLE },
    metric_name: { type: DataTypes.STRING(255) },
    description: { type: DataTypes.TEXT },
    server_name: { type: DataTypes.STRING(100) },
    client_name: { type: DataTypes.STRING(100) },
    anomaly: { type: DataTypes.INTEGER },
    status: { type: DataTypes.INTEGER },
    importance: { type: DataTypes.DOUBLE },
    created_at: { type: DataTypes.DATE },
    unix_timestamp: { type: DataTypes.BIGINT },
    created_date: { type: DataTypes.DATE },
}, {
    tableName: 'logs',
    timestamps: false,
});

export const Permission = sequelize.define('permissions', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(100), allowNull: false, unique: true },
    resource: { type: DataTypes.STRING(50), allowNull: false },
    action: { type: DataTypes.STRING(50), allowNull: false },
    description: { type: DataTypes.TEXT },
    created_at: { type: DataTypes.DATE },
    updated_at: { type: DataTypes.DATE },
}, {
    tableName: 'permissions',
    timestamps: false,
});

export const RolePermission = sequelize.define('role_permissions', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    role: { type: DataTypes.ENUM('admin', 'manager', 'user', 'viewer'), allowNull: false },
    permission_id: { type: DataTypes.INTEGER, allowNull: false },
    created_at: { type: DataTypes.DATE },
}, {
    tableName: 'role_permissions',
    timestamps: false,
});

// Asociaciones
User.hasMany(UserTeam, { foreignKey: 'user_id', as: 'userTeams' });
UserTeam.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

Team.hasMany(UserTeam, { foreignKey: 'team_id', as: 'memberships' });
UserTeam.belongsTo(Team, { foreignKey: 'team_id', as: 'team' });

Permission.hasMany(RolePermission, { foreignKey: 'permission_id', as: 'rolePermissions' });
RolePermission.belongsTo(Permission, { foreignKey: 'permission_id', as: 'permission' });

// Modelos de Chat
export const Conversation = sequelize.define('conversations', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    user_id: { type: DataTypes.UUID, allowNull: false },
    title: { type: DataTypes.TEXT },
    context: { type: DataTypes.JSONB },
    active: { type: DataTypes.BOOLEAN, defaultValue: true },
    created_at: { type: DataTypes.DATE },
    updated_at: { type: DataTypes.DATE },
}, {
    tableName: 'conversations',
    timestamps: false,
});

export const Message = sequelize.define('messages', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    conversation_id: { type: DataTypes.UUID, allowNull: false },
    role: { type: DataTypes.ENUM('user', 'assistant', 'system'), allowNull: false },
    content: { type: DataTypes.TEXT, allowNull: false },
    metadata: { type: DataTypes.JSONB },
    tokens_used: { type: DataTypes.INTEGER },
    response_time_ms: { type: DataTypes.INTEGER },
    created_at: { type: DataTypes.DATE },
}, {
    tableName: 'messages',
    timestamps: false,
});

export const McpToolUsage = sequelize.define('mcp_tool_usage', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    message_id: { type: DataTypes.UUID, allowNull: false },
    tool_name: { type: DataTypes.STRING(100), allowNull: false },
    tool_arguments: { type: DataTypes.JSONB },
    tool_result: { type: DataTypes.JSONB },
    execution_time_ms: { type: DataTypes.INTEGER },
    success: { type: DataTypes.BOOLEAN, defaultValue: true },
    error_message: { type: DataTypes.TEXT },
    created_at: { type: DataTypes.DATE },
}, {
    tableName: 'mcp_tool_usage',
    timestamps: false,
});

// Asociaciones de Chat
User.hasMany(Conversation, { foreignKey: 'user_id', as: 'conversations' });
Conversation.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

Conversation.hasMany(Message, { foreignKey: 'conversation_id', as: 'messages' });
Message.belongsTo(Conversation, { foreignKey: 'conversation_id', as: 'conversation' });

Message.hasMany(McpToolUsage, { foreignKey: 'message_id', as: 'toolUsages' });
McpToolUsage.belongsTo(Message, { foreignKey: 'message_id', as: 'message' });

// Modelos de Tasks y Notificaciones
export const Task = sequelize.define('tasks', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    title: { type: DataTypes.TEXT, allowNull: false },
    description: { type: DataTypes.TEXT },
    status: { type: DataTypes.ENUM('pending', 'in_progress', 'completed', 'cancelled'), defaultValue: 'pending' },
    priority: { type: DataTypes.ENUM('low', 'medium', 'high', 'urgent'), defaultValue: 'medium' },
    assigned_to: { type: DataTypes.UUID },
    team_id: { type: DataTypes.INTEGER },
    due_date: { type: DataTypes.DATE },
    created_by: { type: DataTypes.UUID, allowNull: false },
    created_at: { type: DataTypes.DATE },
    updated_at: { type: DataTypes.DATE },
}, {
    tableName: 'tasks',
    timestamps: false,
});

export const TaskComment = sequelize.define('task_comments', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    task_id: { type: DataTypes.UUID, allowNull: false },
    author_id: { type: DataTypes.UUID, allowNull: false },
    content: { type: DataTypes.TEXT, allowNull: false },
    created_at: { type: DataTypes.DATE },
    updated_at: { type: DataTypes.DATE },
}, {
    tableName: 'task_comments',
    timestamps: false,
});

export const TaskAttachment = sequelize.define('task_attachments', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    task_id: { type: DataTypes.UUID, allowNull: false },
    filename: { type: DataTypes.TEXT, allowNull: false },
    original_name: { type: DataTypes.TEXT, allowNull: false },
    mime_type: { type: DataTypes.TEXT, allowNull: false },
    size_bytes: { type: DataTypes.BIGINT, allowNull: false },
    storage_path: { type: DataTypes.TEXT, allowNull: false },
    uploaded_by: { type: DataTypes.UUID, allowNull: false },
    uploaded_at: { type: DataTypes.DATE },
}, {
    tableName: 'task_attachments',
    timestamps: false,
});

export const Notification = sequelize.define('notifications', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    user_id: { type: DataTypes.UUID, allowNull: false },
    type: { type: DataTypes.ENUM('task_assigned', 'task_updated', 'task_completed', 'task_deleted', 'mention', 'system'), allowNull: false },
    title: { type: DataTypes.TEXT, allowNull: false },
    description: { type: DataTypes.TEXT },
    read: { type: DataTypes.BOOLEAN, defaultValue: false },
    archived: { type: DataTypes.BOOLEAN, defaultValue: false },
    related_entity_type: { type: DataTypes.STRING(50) },
    related_entity_id: { type: DataTypes.UUID },
    metadata: { type: DataTypes.JSONB },
    created_at: { type: DataTypes.DATE },
}, {
    tableName: 'notifications',
    timestamps: false,
});

export const AuditLog = sequelize.define('audit_logs', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    user_id: { type: DataTypes.UUID, allowNull: false },
    action: { type: DataTypes.ENUM('task_created', 'task_updated', 'task_deleted', 'task_assigned', 'comment_created', 'comment_deleted', 'attachment_uploaded', 'attachment_deleted'), allowNull: false },
    entity_type: { type: DataTypes.STRING(50), allowNull: false },
    entity_id: { type: DataTypes.UUID },
    entity_title: { type: DataTypes.TEXT },
    old_values: { type: DataTypes.JSONB },
    new_values: { type: DataTypes.JSONB },
    ip_address: { type: DataTypes.STRING(45) },
    user_agent: { type: DataTypes.TEXT },
    created_at: { type: DataTypes.DATE },
}, {
    tableName: 'audit_logs',
    timestamps: false,
});

// Asociaciones de Tasks
User.hasMany(Task, { foreignKey: 'assigned_to', as: 'assignedTasks' });
Task.belongsTo(User, { foreignKey: 'assigned_to', as: 'assignee' });

User.hasMany(Task, { foreignKey: 'created_by', as: 'createdTasks' });
Task.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });

Team.hasMany(Task, { foreignKey: 'team_id', as: 'tasks' });
Task.belongsTo(Team, { foreignKey: 'team_id', as: 'team' });

Task.hasMany(TaskComment, { foreignKey: 'task_id', as: 'comments' });
TaskComment.belongsTo(Task, { foreignKey: 'task_id', as: 'task' });

Task.hasMany(TaskAttachment, { foreignKey: 'task_id', as: 'attachments' });
TaskAttachment.belongsTo(Task, { foreignKey: 'task_id', as: 'task' });

User.hasMany(TaskComment, { foreignKey: 'author_id', as: 'comments' });
TaskComment.belongsTo(User, { foreignKey: 'author_id', as: 'author' });

User.hasMany(TaskAttachment, { foreignKey: 'uploaded_by', as: 'uploadedAttachments' });
TaskAttachment.belongsTo(User, { foreignKey: 'uploaded_by', as: 'uploader' });

// Asociaciones de Notificaciones
User.hasMany(Notification, { foreignKey: 'user_id', as: 'notifications' });
Notification.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// Asociaciones de Auditoría
User.hasMany(AuditLog, { foreignKey: 'user_id', as: 'auditLogs' });
AuditLog.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// Modelo de Configuraciones de Integración
export const IntegrationConfig = sequelize.define('integration_configs', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    user_id: { type: DataTypes.UUID, allowNull: false },
    integration_type: { type: DataTypes.STRING(50), allowNull: false },
    config: { type: DataTypes.JSONB, allowNull: false },
    site_id: { type: DataTypes.STRING(100) }, // cloudId de Atlassian (para multi-site)
    is_default: { type: DataTypes.BOOLEAN, defaultValue: false }, // sitio predeterminado del usuario
    status: { type: DataTypes.STRING(20), defaultValue: 'active' },
    last_sync_at: { type: DataTypes.DATE },
    error_message: { type: DataTypes.TEXT },
    created_at: { type: DataTypes.DATE },
    updated_at: { type: DataTypes.DATE },
}, {
    tableName: 'integration_configs',
    timestamps: false,
});

// Asociaciones de IntegrationConfig
User.hasMany(IntegrationConfig, { foreignKey: 'user_id', as: 'integrations' });
IntegrationConfig.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// Analisis Historial
export const AnalysisHistory = sequelize.define('analysis_history', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    user_id: { type: DataTypes.UUID, allowNull: true },
    analysis_type: { type: DataTypes.TEXT },
    parameters: { type: DataTypes.JSONB },
    result_summary: { type: DataTypes.TEXT },
    anomalies_detected: { type: DataTypes.INTEGER },
    details: { type: DataTypes.JSONB },
    created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
}, {
    tableName: 'analysis_history',
    timestamps: false,
});

// Asociaciones de AnalysisHistory
User.hasMany(AnalysisHistory, { foreignKey: 'user_id', as: 'analysisHistory' });
AnalysisHistory.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// Modelo de Flujo Óptimo de Workflow
export const OptimalFlow = sequelize.define('optimal_flows', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    project_key: { type: DataTypes.STRING(50), allowNull: false, unique: true },
    name: { type: DataTypes.STRING(200) },
    states: { type: DataTypes.JSONB, allowNull: false },  // Array de estados con targetTimeHours, wipLimit
    target_metrics: { type: DataTypes.JSONB },  // avgCycleTime, throughput, flowEfficiency
    created_by: { type: DataTypes.UUID },
    created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
}, {
    tableName: 'optimal_flows',
    timestamps: false,
});

// Asociaciones de OptimalFlow
User.hasMany(OptimalFlow, { foreignKey: 'created_by', as: 'optimalFlows' });
OptimalFlow.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });

export async function testConnection() {
    await sequelize.authenticate();
}
