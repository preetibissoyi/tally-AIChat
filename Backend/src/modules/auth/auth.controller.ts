import type { Request, Response } from "express";
import { getAuthCookieOptions, getCookieName } from "../../config/cookies";
import { loginSchema, registerSchema } from "./auth.schema";
import { loginUser, registerUser, signAuthToken } from "./auth.service";

function sendValidationError(res: Response, issues: { path: PropertyKey[]; message: string }[]) {
  res.status(400).json({
    success: false,
    message: "Invalid request",
    errors: issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    })),
  });
}

function sendAuthSuccess(
  res: Response,
  user: { id: string; name: string; email: string },
  status = 200
) {
  const token = signAuthToken(user.id);
  res.cookie(getCookieName(), token, getAuthCookieOptions());
  res.status(status).json({
    success: true,
    user,
  });
}

export async function register(req: Request, res: Response): Promise<void> {
  const result = registerSchema.safeParse(req.body);
  if (!result.success) {
    sendValidationError(res, result.error.issues);
    return;
  }

  try {
    const user = await registerUser(result.data);
    sendAuthSuccess(res, user, 201);
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    res.status(status).json({
      success: false,
      message:
        status === 409
          ? "An account with this email already exists."
          : "Unable to create your account.",
    });
  }
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = loginSchema.safeParse(req.body);
  if (!result.success) {
    sendValidationError(res, result.error.issues);
    return;
  }

  try {
    const user = await loginUser(result.data);
    sendAuthSuccess(res, user);
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    res.status(status).json({
      success: false,
      message:
        status === 401 ? "Invalid email or password." : "Unable to sign in.",
    });
  }
}

export function logout(_req: Request, res: Response): void {
  res.clearCookie(getCookieName(), {
    ...getAuthCookieOptions(),
    maxAge: 0,
  });
  res.status(200).json({
    success: true,
    message: "Signed out",
  });
}

export function me(req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    user: req.user,
  });
}
