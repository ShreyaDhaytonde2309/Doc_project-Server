import express from "express";

import { queryAskController } from "../controllers/query/queryAsk.controller";
import { validateQuestion } from "../middleware/validateInput";

const router = express.Router();

router.post("/", validateQuestion, queryAskController);

export default router;
