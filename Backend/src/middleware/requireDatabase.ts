import type { NextFunction, Request, Response } from "express";
import { ensureDatabaseConnected, isDatabaseConnected } from "../config/db";

export function requireDatabase(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (isDatabaseConnected()) {
    next();
    return;
  }

  void ensureDatabaseConnected();
  res.status(503).json({
    success: false,
    message: "Database is unavailable. Please try again later.",
  });
}
