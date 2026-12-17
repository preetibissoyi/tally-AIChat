import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { getCookieName } from "../config/cookies";
import { User } from "../models/User";

interface TokenPayload {
  userId: string;
}

function readToken(req: Request): string | null {
  const cookieToken = req.cookies?.[getCookieName()];
  if (typeof cookieToken === "string" && cookieToken.trim()) {
    return cookieToken.trim();
  }

  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }

  return null;
}

async function loadUserFromToken(token: string) {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error("JWT_SECRET is not set");
  }

  const payload = jwt.verify(token, secret) as TokenPayload;
  if (!payload?.userId) {
    return null;
  }

  const user = await User.findById(payload.userId).select("name email");
  if (!user) {
    return null;
  }

  return {
    id: user.id as string,
    name: user.name,
    email: user.email,
  };
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = readToken(req);
    if (token) {
      const user = await loadUserFromToken(token);
      if (user) {
        req.user = user;
      }
    }
    next();
  } catch {
    next();
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = readToken(req);
    if (!token) {
      res.status(401).json({
        success: false,
        message: "Please sign in to continue.",
      });
      return;
    }

    const user = await loadUserFromToken(token);
    if (!user) {
      res.status(401).json({
        success: false,
        message: "Your session has expired. Please sign in again.",
      });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({
      success: false,
      message: "Your session has expired. Please sign in again.",
    });
  }
}
