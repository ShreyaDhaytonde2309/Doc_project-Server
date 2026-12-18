import express from "express";

import { MAX_BATCH_FILES } from "../constants/limits";

import { ingestProcessController } from "../controllers/ingest/ingestProcess.controller";
import { ingestUploadController } from "../controllers/ingest/ingestUpload.controller";
import { upload } from "../middleware/upload";

const router = express.Router();

router.post("/", upload.array("files", MAX_BATCH_FILES), ingestUploadController);
router.post("/process", ingestProcessController);

export default router;
