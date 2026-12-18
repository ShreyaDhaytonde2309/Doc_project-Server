import express from "express";

import { documentsDeleteController } from "../controllers/documents/documentsDelete.controller";
import { documentsDownloadByIdController } from "../controllers/documents/documentsDownloadById.controller";
import { documentsDownloadByNameController } from "../controllers/documents/documentsDownloadByName.controller";
import { documentsListController } from "../controllers/documents/documentsList.controller";
import { documentsViewByIdController } from "../controllers/documents/documentsViewById.controller";
import { documentsViewByNameController } from "../controllers/documents/documentsViewByName.controller";
import { requireAdmin } from "../middleware/auth";

const router = express.Router();

router.get("/", documentsListController);
router.get("/by-name/:name/download", documentsDownloadByNameController);
router.get("/by-name/:name/view", documentsViewByNameController);
router.get("/:id/download", documentsDownloadByIdController);
router.get("/:id/view", documentsViewByIdController);
router.delete("/:id", requireAdmin, documentsDeleteController);

export default router;
