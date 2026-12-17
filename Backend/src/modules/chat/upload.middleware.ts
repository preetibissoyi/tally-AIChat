import multer from "multer";
import { isAllowedUpload, MAX_FILE_BYTES, MAX_FILES } from "./file.processor";

export const chatUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: MAX_FILES,
  },
  fileFilter: (_req, file, callback) => {
    if (isAllowedUpload(file)) {
      callback(null, true);
      return;
    }
    callback(
      new Error("Only images, PDFs, Excel, CSV, and Word documents are allowed.")
    );
  },
});
