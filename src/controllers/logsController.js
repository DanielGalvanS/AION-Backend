import { Op } from 'sequelize';
import { Log } from '../models/index.js';

export async function getLogs(req, res) {
    try {
        const {
            page = 1,
            limit = 50,
            sort = 'created_date',
            order = 'desc',
            // filtros
            event_type,
            metric_name,
            server_name,
            client_name,
            status,
            anomaly,
            from, // fecha o datetime ISO
            to,   // fecha o datetime ISO
            q,    // texto full-text simple en description
        } = req.query;

        const pageNum = Math.max(parseInt(page, 10) || 1, 1);
        const pageSize = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 500);

        const where = {};

        if (event_type) where.event_type = event_type;
        if (metric_name) where.metric_name = metric_name;
        if (server_name) where.server_name = server_name;
        if (client_name) where.client_name = client_name;
        if (status !== undefined) where.status = Number(status);
        if (anomaly !== undefined) where.anomaly = Number(anomaly);

        if (from || to) {
            where.created_date = {};
            if (from) where.created_date[Op.gte] = new Date(from);
            if (to) where.created_date[Op.lte] = new Date(to);
        }

        if (q) {
            where.description = { [Op.iLike]: `%${q}%` };
        }

        const validSortFields = new Set([
            'created_date', 'created_at', 'timestamp', 'date', 'value', 'importance', 'status', 'anomaly', 'event_type', 'metric_name'
        ]);
        const sortField = validSortFields.has(sort) ? sort : 'created_date';
        const sortOrder = String(order).toLowerCase() === 'asc' ? 'ASC' : 'DESC';

        const { rows, count } = await Log.findAndCountAll({
            where,
            order: [[sortField, sortOrder]],
            limit: pageSize,
            offset: (pageNum - 1) * pageSize,
        });

        res.json({
            data: rows,
            page: pageNum,
            limit: pageSize,
            total: count,
            totalPages: Math.ceil(count / pageSize)
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}


