import express from "express";
import {
    getHistoryByLog,
    createHistory,
    getHistoryItemById
  } from "../controllers/analysisHistoryController.js";

const router = express.Router();

// GET /api/analysis/history/:logId
router.get("/history/:logId", getHistoryByLog);

// POST /api/analysis/history
router.post("/history", createHistory);

router.get("/item/:id", getHistoryItemById);

export default router;
