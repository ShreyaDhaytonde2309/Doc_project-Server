import crypto from "crypto";
import fs from "fs";
import multer from "multer";
import path from "path";

import { MAX_UPLOAD_SIZE_BYTES, MAX_BATCH_FILES } from "../constants/limits";

const TMP_DIR = path.join(__dirname, "../../tmp-uploads");

fs.mkdirSync(TMP_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, TMP_DIR),
  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${extension}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_SIZE_BYTES,
    files: MAX_BATCH_FILES,
  },
});

export { upload };
