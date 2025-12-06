import express from "express";
import { analyzeOne } from "../controllers/anomalyAnalysisController.js";

const router = express.Router();

router.post("/analyze-one", analyzeOne);

export default router;
