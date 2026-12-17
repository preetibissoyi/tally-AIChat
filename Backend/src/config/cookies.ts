import type { CookieOptions } from "express";

export function getCookieName(): string {
  return process.env.COOKIE_NAME?.trim() || "tally_ai_token";
}

export function getAuthCookieOptions(): CookieOptions {
  const isProduction = process.env.NODE_ENV === "production";

  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}
