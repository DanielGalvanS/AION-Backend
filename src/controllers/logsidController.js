import { Log } from "../models/index.js";

export async function getLogById(req, res) {
    try {
        const { id } = req.params;

        const log = await Log.findByPk(id);

        if (! log) {
            return res. status(404).json({ message: "Log no encontrado" });
        }

        res.json(log);
    } catch (error) {
        console.error("Error fetching log by id:", error);
        res.status(500). json({ message: error.message });
    }
}