import { Op, fn, col } from "sequelize"
import { Log } from "../models/index.js"

export async function getLogsMetrics(req, res) {
  try {
    const {
      event_type,
      metric_name,
      server_name,
      client_name,
      status,
      anomaly,
      from,
      to,
      q,
    } = req.query

    const where = {}

    if (event_type) where.event_type = event_type
    if (metric_name) where.metric_name = metric_name
    if (server_name) where.server_name = server_name
    if (client_name) where.client_name = client_name
    if (status !== undefined) where.status = Number(status)
    if (anomaly !== undefined) where.anomaly = Number(anomaly)

    if (from || to) {
      where.timestamp = {}
      if (from) where.timestamp[Op.gte] = new Date(from)
      if (to) where.timestamp[Op.lte] = new Date(to)
    }

    if (q) {
      where.description = { [Op.iLike]: `%${q}%` }
    }

    const rows = await Log.findAll({
      where,
      attributes: [
        "metric_name",
        [fn("COUNT", col("*")), "count"],
      ],
      group: ["metric_name"],
      order: [[fn("COUNT", col("*")), "DESC"]],
      raw: true,
    })

    const by_metric = rows.map((r) => ({
      metric: r.metric_name || "(unknown)",
      count: Number(r.count),
    }))

    const total = by_metric.reduce((acc, m) => acc + m.count, 0)

    res.json({
      total,
      by_metric,
    })
  } catch (error) {
    console.error("Error in getLogsMetrics:", error)
    res.status(500).json({ message: error.message })
  }
}