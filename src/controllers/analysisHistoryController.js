import { AnalysisHistory, User } from "../models/index.js";
import { sequelize } from "../config/database.js";

export async function getHistoryByLog(req, res) {
  try {
    const { logId } = req.params;

    const history = await AnalysisHistory.findAll({
      where: sequelize.literal(`parameters->>'logId' = '${logId}'`),
      order: [["created_at", "DESC"]],
    });

    const enriched = [];

    for (const item of history) {
      const user = item.user_id ? await User.findByPk(item.user_id) : null;

      enriched.push({
        ...item.toJSON(),
        user_name: user?.display_name || "Usuario desconocido",
      });
    }

    return res.json({ history: enriched });

  } catch (error) {
    console.error("Error obteniendo historial:", error);
    return res.status(500).json({ error: "Error al obtener historial" });
  }
}


export async function createHistory(req, res) {
  try {
    const { logId, userId, prompt, result } = req.body;

    const newEntry = await AnalysisHistory.create({
      user_id: userId,
      analysis_type: "anomaly_analysis",
      parameters: { logId },
      result_summary: result?.problema_detectado || null,
      anomalies_detected: result?.soluciones?.length ?? 0,
      details: {
        prompt,
        fullResult: result
      }
    });

    return res.json({ history: newEntry });

  } catch (err) {
    console.error("Error guardando historial:", err);
    return res.status(500).json({ error: "Error al guardar historial" });
  }
}

export async function getHistoryItemById(req, res) {
  try {
    const { id } = req.params;

    const entry = await AnalysisHistory.findByPk(id);

    if (!entry) {
      return res.status(404).json({ error: "No encontrado" });
    }

    return res.json({ entry });

  } catch (err) {
    console.error("Error obteniendo entrada:", err);
    return res.status(500).json({ error: "Error al obtener entrada" });
  }
}
