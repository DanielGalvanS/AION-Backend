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

export async function testConnection() {
    await sequelize.authenticate();
}


