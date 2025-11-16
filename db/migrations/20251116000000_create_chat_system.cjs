'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Crear tabla de conversaciones
        await queryInterface.createTable('conversations', {
            id: {
                type: Sequelize.UUID,
                defaultValue: Sequelize.literal('gen_random_uuid()'),
                primaryKey: true,
            },
            user_id: {
                type: Sequelize.UUID,
                allowNull: false,
                references: {
                    model: 'users',
                    key: 'id',
                },
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE',
            },
            title: {
                type: Sequelize.TEXT,
                allowNull: true,
                comment: 'Título de la conversación (generado automáticamente del primer mensaje)',
            },
            context: {
                type: Sequelize.JSONB,
                allowNull: true,
                comment: 'Contexto adicional de la conversación (filtros, parámetros, etc.)',
            },
            active: {
                type: Sequelize.BOOLEAN,
                defaultValue: true,
            },
            created_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('NOW()'),
            },
            updated_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('NOW()'),
            },
        });

        // Crear índices para conversations
        await queryInterface.addIndex('conversations', ['user_id']);
        await queryInterface.addIndex('conversations', ['created_at']);
        await queryInterface.addIndex('conversations', ['active']);

        // Crear tabla de mensajes
        await queryInterface.createTable('messages', {
            id: {
                type: Sequelize.UUID,
                defaultValue: Sequelize.literal('gen_random_uuid()'),
                primaryKey: true,
            },
            conversation_id: {
                type: Sequelize.UUID,
                allowNull: false,
                references: {
                    model: 'conversations',
                    key: 'id',
                },
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE',
            },
            role: {
                type: Sequelize.ENUM('user', 'assistant', 'system'),
                allowNull: false,
                comment: 'Rol del mensaje: user (usuario), assistant (IA), system (sistema)',
            },
            content: {
                type: Sequelize.TEXT,
                allowNull: false,
                comment: 'Contenido del mensaje',
            },
            metadata: {
                type: Sequelize.JSONB,
                allowNull: true,
                comment: 'Metadatos adicionales: tokens usados, tiempo de respuesta, herramientas usadas, etc.',
            },
            tokens_used: {
                type: Sequelize.INTEGER,
                allowNull: true,
                comment: 'Cantidad de tokens utilizados en este mensaje',
            },
            response_time_ms: {
                type: Sequelize.INTEGER,
                allowNull: true,
                comment: 'Tiempo de respuesta en milisegundos',
            },
            created_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('NOW()'),
            },
        });

        // Crear índices para messages
        await queryInterface.addIndex('messages', ['conversation_id']);
        await queryInterface.addIndex('messages', ['created_at']);
        await queryInterface.addIndex('messages', ['role']);

        // Crear tabla para tracking de uso de herramientas del MCP
        await queryInterface.createTable('mcp_tool_usage', {
            id: {
                type: Sequelize.INTEGER,
                primaryKey: true,
                autoIncrement: true,
            },
            message_id: {
                type: Sequelize.UUID,
                allowNull: false,
                references: {
                    model: 'messages',
                    key: 'id',
                },
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE',
            },
            tool_name: {
                type: Sequelize.STRING(100),
                allowNull: false,
                comment: 'Nombre de la herramienta MCP utilizada',
            },
            tool_arguments: {
                type: Sequelize.JSONB,
                allowNull: true,
                comment: 'Argumentos pasados a la herramienta',
            },
            tool_result: {
                type: Sequelize.JSONB,
                allowNull: true,
                comment: 'Resultado devuelto por la herramienta',
            },
            execution_time_ms: {
                type: Sequelize.INTEGER,
                allowNull: true,
                comment: 'Tiempo de ejecución de la herramienta',
            },
            success: {
                type: Sequelize.BOOLEAN,
                defaultValue: true,
            },
            error_message: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            created_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('NOW()'),
            },
        });

        // Crear índices para mcp_tool_usage
        await queryInterface.addIndex('mcp_tool_usage', ['message_id']);
        await queryInterface.addIndex('mcp_tool_usage', ['tool_name']);
        await queryInterface.addIndex('mcp_tool_usage', ['created_at']);
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.dropTable('mcp_tool_usage');
        await queryInterface.dropTable('messages');
        await queryInterface.dropTable('conversations');
    },
};

