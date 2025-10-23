import { sequelize } from '../config/database.js';
import { QueryTypes } from 'sequelize';

const ALLOWED_METRICS = [
    'Attepts_Number_Batch',
    'Attepts_Number_COMPLETE',
    'Attepts_Number_EOP',
    'Batch File Size',
    'Batch_file_in_Check2_FTP_failed_connect',
    'Batch_file_in_Check3_FTP_426',
    'Batch_file_in_Check4_FTP_451',
    'Batch_file_in_Check5_FTP_452',
    'Batch_file_in_Check6_FTP_552',
    'Batch_file_in_Check7_FTP_TCP_IP',
    'Batch_File_Size',
    'COMPLETE_file_in_Check2_FTP_failed_connect',
    'COMPLETE_file_in_Check3_FTP_426',
    'COMPLETE_file_in_Check4_FTP_451',
    'COMPLETE_file_in_Check5_FTP_452',
    'COMPLETE_file_in_Check6_FTP_552',
    'COMPLETE_file_in_Check7_FTP_TCP_IP',
    'COMPLETE_File_Size',
    'EOP_file_in_Check2_FTP_failed_connect',
    'EOP_file_in_Check3_FTP_426',
    'EOP_file_in_Check4_FTP_451',
    'EOP_file_in_Check5_FTP_452',
    'EOP_file_in_Check6_FTP_552',
    'EOP_file_in_Check7_FTP_TCP_IP',
    'EOP_File_Size',
    'File size batch',
    'FILES_NOT_FOUND',
    'Finished_moving_Batch_files_to_history',
    'Finished_moving_COMPLETE_files_to_history',
    'Finished_moving_EOP_files_to_history',
    'FTP_BATCH_File_Size',
    'FTP_Batch_Time',
    'FTP_CMPLT_Time',
    'FTP_COMPLETE_File_Size',
    'FTP_EOP_File_Size',
    'FTP_EOP_Time',
    'Merge_Batch_File',
    'Merge_Batch_Time',
    'Merge_CMPLT_Time',
    'Merge_COMPLETE_File',
    'Merge_EOP_File',
    'Merge_EOP_Time',
    'PROCESS_COMPLETE',
    'PROCESS_Time',
    'Prueba',
];

const CRITICAL_METRICS = [
    'Batch_file_in_Check2_FTP_failed_connect',
    'Batch_file_in_Check3_FTP_426',
    'Batch_file_in_Check4_FTP_451',
    'Batch_file_in_Check5_FTP_452',
    'Batch_file_in_Check6_FTP_552',
    'Batch_file_in_Check7_FTP_TCP_IP',
    'COMPLETE_file_in_Check2_FTP_failed_connect',
    'COMPLETE_file_in_Check3_FTP_426',
    'COMPLETE_file_in_Check4_FTP_451',
    'COMPLETE_file_in_Check5_FTP_452',
    'COMPLETE_file_in_Check6_FTP_552',
    'COMPLETE_file_in_Check7_FTP_TCP_IP',
    'EOP_file_in_Check2_FTP_failed_connect',
    'EOP_file_in_Check3_FTP_426',
    'EOP_file_in_Check4_FTP_451',
    'EOP_file_in_Check5_FTP_452',
    'EOP_file_in_Check6_FTP_552',
    'EOP_file_in_Check7_FTP_TCP_IP',
    'FILES_NOT_FOUND',
];

const IMPORTANT_METRICS = [
    'FTP_Batch_Time',
    'FTP_CMPLT_Time',
    'FTP_EOP_Time',
    'Merge_Batch_Time',
    'Merge_CMPLT_Time',
    'Merge_EOP_Time',
    'PROCESS_Time',
];

const MEDIUM_METRICS = [
    'Attepts_Number_Batch',
    'Attepts_Number_COMPLETE',
    'Attepts_Number_EOP',
    'Batch File Size',
    'Batch_File_Size',
    'COMPLETE_File_Size',
    'EOP_File_Size',
    'FTP_BATCH_File_Size',
    'FTP_COMPLETE_File_Size',
    'FTP_EOP_File_Size',
    'File size batch',
];

const OPERATIVE_METRICS = [
    'Finished_moving_Batch_files_to_history',
    'Finished_moving_COMPLETE_files_to_history',
    'Finished_moving_EOP_files_to_history',
    'Merge_Batch_File',
    'Merge_COMPLETE_File',
    'Merge_EOP_File',
    'PROCESS_COMPLETE',
    'Prueba',
];

function parseDateOrDefault(value, fallback) {
    const d = value ? new Date(value) : null;
    return isNaN(d?.getTime?.()) ? fallback : d;
}

function buildWhere(from, to, filters) {
    const clauses = ['timestamp BETWEEN :from AND :to'];
    const params = { from, to };
    if (filters?.server_name) {
        clauses.push('server_name = :server_name');
        params.server_name = filters.server_name;
    }
    if (filters?.client_name) {
        clauses.push('client_name = :client_name');
        params.client_name = filters.client_name;
    }
    if (filters?.status !== undefined) {
        clauses.push('status = :status');
        params.status = Number(filters.status);
    }
    if (filters?.anomaly !== undefined) {
        clauses.push('anomaly = :anomaly');
        params.anomaly = Number(filters.anomaly);
    }
    return { sql: clauses.join(' AND '), params };
}

function onlyAllowedMetrics(metrics) {
    return metrics.filter(m => ALLOWED_METRICS.includes(m));
}

function groupBy(arr, key) {
    return arr.reduce((acc, item) => {
        const k = item[key];
        if (!acc[k]) acc[k] = [];
        acc[k].push(item);
        return acc;
    }, {});
}

export async function getDashboard(req, res) {
    try {
        const now = new Date();
        const defaultFrom = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        const from = parseDateOrDefault(req.query.from, defaultFrom);
        const to = parseDateOrDefault(req.query.to, now);
        const interval = ['hour', 'day'].includes(String(req.query.interval)) ? req.query.interval : 'day';

        const selectedMetrics = (req.query.metrics || '')
            .split(',')
            .map(s => s.trim())
            .filter(Boolean);
        const metricsFilter = selectedMetrics.length ? onlyAllowedMetrics(selectedMetrics) : ALLOWED_METRICS;

        const { sql: baseWhere, params: baseParams } = buildWhere(from, to, {
            server_name: req.query.server_name,
            client_name: req.query.client_name,
            status: req.query.status,
            anomaly: req.query.anomaly,
        });

        // Totales generales
        const totalsSql = `
      SELECT 
        COUNT(*)::BIGINT AS total_logs,
        SUM(CASE WHEN anomaly IS NOT NULL AND anomaly <> 0 THEN 1 ELSE 0 END)::BIGINT AS total_anomalies
      FROM public.logs
      WHERE ${baseWhere};
    `;
        const [totals] = await sequelize.query(totalsSql, { replacements: baseParams, type: QueryTypes.SELECT });

        // Totales por status
        const statusSql = `
      SELECT status, COUNT(*)::BIGINT AS count
      FROM public.logs
      WHERE ${baseWhere}
      GROUP BY status
      ORDER BY status ASC;
    `;
        const statuses = await sequelize.query(statusSql, { replacements: baseParams, type: QueryTypes.SELECT });

        // Resumen por métrica (count/avg/min/max/last_seen)
        const metricsSummarySql = `
      SELECT metric_name,
             COUNT(*)::BIGINT AS count,
             AVG(value) AS avg_value,
             MIN(value) AS min_value,
             MAX(value) AS max_value,
             MAX(timestamp) AS last_seen
      FROM public.logs
      WHERE ${baseWhere}
      GROUP BY metric_name;
    `;
        const rawSummary = await sequelize.query(metricsSummarySql, { replacements: baseParams, type: QueryTypes.SELECT });

        // Último valor por métrica
        const lastValueSql = `
      SELECT DISTINCT ON (metric_name) metric_name, value AS last_value, timestamp AS last_value_at
      FROM public.logs
      WHERE ${baseWhere}
      ORDER BY metric_name, timestamp DESC;
    `;
        const lastValues = await sequelize.query(lastValueSql, { replacements: baseParams, type: QueryTypes.SELECT });
        const metricToLast = Object.fromEntries(lastValues.map(r => [r.metric_name, { last_value: r.last_value, last_value_at: r.last_value_at }]));

        const metricsSummary = rawSummary
            .filter(r => metricsFilter.includes(r.metric_name))
            .map(r => ({
                metric_name: r.metric_name,
                count: Number(r.count),
                avg_value: r.avg_value === null ? null : Number(r.avg_value),
                min_value: r.min_value === null ? null : Number(r.min_value),
                max_value: r.max_value === null ? null : Number(r.max_value),
                last_seen: r.last_seen,
                last_value: metricToLast[r.metric_name]?.last_value ?? null,
                last_value_at: metricToLast[r.metric_name]?.last_value_at ?? null,
            }));

        // Series temporales por métrica
        const timeSeriesSql = `
      SELECT date_trunc(:interval, timestamp) AS bucket,
             metric_name,
             COUNT(*)::BIGINT AS count,
             AVG(value) AS avg_value
      FROM public.logs
      WHERE ${baseWhere}
      GROUP BY bucket, metric_name
      ORDER BY bucket ASC;
    `;
        const timeSeriesRaw = await sequelize.query(timeSeriesSql, { replacements: { ...baseParams, interval }, type: QueryTypes.SELECT });
        const timeSeries = timeSeriesRaw
            .filter(r => metricsFilter.includes(r.metric_name))
            .map(r => ({
                bucket: r.bucket,
                metric_name: r.metric_name,
                count: Number(r.count),
                avg_value: r.avg_value === null ? null : Number(r.avg_value),
            }));

        // Top servidores y clientes
        const topServersSql = `
      SELECT server_name, COUNT(*)::BIGINT AS count
      FROM public.logs
      WHERE ${baseWhere}
      GROUP BY server_name
      ORDER BY count DESC NULLS LAST
      LIMIT 10;
    `;
        const topClientsSql = `
      SELECT client_name, COUNT(*)::BIGINT AS count
      FROM public.logs
      WHERE ${baseWhere}
      GROUP BY client_name
      ORDER BY count DESC NULLS LAST
      LIMIT 10;
    `;
        const [topServers, topClients] = await Promise.all([
            sequelize.query(topServersSql, { replacements: baseParams, type: QueryTypes.SELECT }),
            sequelize.query(topClientsSql, { replacements: baseParams, type: QueryTypes.SELECT }),
        ]);

        // Resumen por grupos con base en metricsSummary
        const groupSets = {
            CRITICAL: new Set(CRITICAL_METRICS),
            IMPORTANT: new Set(IMPORTANT_METRICS),
            MEDIUM: new Set(MEDIUM_METRICS),
            OPERATIVE: new Set(OPERATIVE_METRICS),
        };
        const groupSummary = { CRITICAL: { count: 0 }, IMPORTANT: { count: 0 }, MEDIUM: { count: 0 }, OPERATIVE: { count: 0 } };
        metricsSummary.forEach(m => {
            for (const [group, set] of Object.entries(groupSets)) {
                if (set.has(m.metric_name)) {
                    groupSummary[group].count += m.count;
                }
            }
        });

        res.json({
            range: { from, to, interval },
            totals: {
                totalLogs: Number(totals?.total_logs || 0),
                totalAnomalies: Number(totals?.total_anomalies || 0),
                statuses: statuses.map(s => ({ status: s.status, count: Number(s.count) })),
            },
            metrics: {
                allowed: ALLOWED_METRICS,
                selected: metricsFilter,
                summary: metricsSummary,
                groups: groupSummary,
            },
            series: timeSeries,
            top: {
                servers: topServers.map(s => ({ server_name: s.server_name, count: Number(s.count) })),
                clients: topClients.map(c => ({ client_name: c.client_name, count: Number(c.count) })),
            },
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}


