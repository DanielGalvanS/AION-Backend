import { sequelize } from '../config/database.js';
import { QueryTypes } from 'sequelize'

function parseDateOrDefault(value, fallback) {
  const d = value ?  new Date(value) : null
  return isNaN(d?. getTime?.()) ? fallback : d
}

export async function getAnomalyStats(req, res) {
  try {
    const now = new Date()
    const defaultFrom = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    
    const from = parseDateOrDefault(req. query.from, defaultFrom)
    const to = parseDateOrDefault(req.query.to, now)
    const interval = ['hour', 'day']. includes(String(req.query. interval)) 
      ? req. query.interval 
      : 'day'

    const seriesSql = `
      SELECT 
        date_trunc(:interval, timestamp) AS bucket,
        COUNT(*)::BIGINT AS count
      FROM public.logs
      WHERE timestamp BETWEEN :from AND :to
        AND anomaly = 1
      GROUP BY bucket
      ORDER BY bucket ASC;
    `

    const series = await sequelize.query(seriesSql, {
      replacements: { from, to, interval },
      type: QueryTypes.SELECT,
    })

    // Total de anomalías
    const totalSql = `
      SELECT COUNT(*)::BIGINT AS total
      FROM public.logs
      WHERE timestamp BETWEEN :from AND :to
        AND anomaly = 1;
    `

    const [totalResult] = await sequelize.query(totalSql, {
      replacements: { from, to },
      type: QueryTypes.SELECT,
    })

    res.json({
      series: series.map((item) => ({
        bucket: item. bucket,
        count: Number(item.count),
      })),
      total: Number(totalResult?. total || 0),
      interval,
      range: { from, to },
    })
  } catch (error) {
    console.error('Error in getAnomalyStats:', error)
    res.status(500).json({ message: error.message })
  }
}