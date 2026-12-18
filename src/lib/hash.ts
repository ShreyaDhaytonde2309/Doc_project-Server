import crypto from "crypto";
import fs from "fs";

import { HTTP_STATUS } from "../constants/httpStatus";

import { AppError } from "./errors";

export function hashFile(filePath: string): Promise<string> {
  if (!filePath || typeof filePath !== "string") {
    return Promise.reject(new AppError(HTTP_STATUS.BAD_REQUEST, "A valid file path is required to compute a hash."));
  }

  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);

    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}
