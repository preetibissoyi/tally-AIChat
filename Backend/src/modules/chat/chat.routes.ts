import type { NextFunction, Request, Response } from "express";
import { Router } from "express";
import { optionalAuth } from "../../middleware/auth";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendMessage } from "./chat.controller";
import { chatUpload } from "./upload.middleware";

const router = Router();

function handleUpload(req: Request, res: Response, next: NextFunction): void {
  chatUpload.array("files", 8)(req, res, (error: unknown) => {
    if (!error) {
      next();
      return;
    }

    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code?: string }).code)
        : "";
    const message =
      code === "LIMIT_FILE_SIZE"
        ? "Each file must be 8MB or smaller."
        : code === "LIMIT_FILE_COUNT"
          ? "You can attach up to 8 files."
          : error instanceof Error
            ? error.message
            : "Unable to upload the selected files.";

    res.status(400).json({
      success: false,
      message,
    });
  });
}

router.post(
  "/",
  handleUpload,
  asyncHandler(optionalAuth),
  asyncHandler(sendMessage)
);

export default router;
