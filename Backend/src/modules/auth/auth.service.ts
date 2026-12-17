import bcrypt from "bcrypt";
import jwt, { type SignOptions } from "jsonwebtoken";
import { User } from "../../models/User";

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function publicUser(user: { id: string; name: string; email: string }) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
  };
}

export function signAuthToken(userId: string): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error("JWT_SECRET is not set");
  }

  return jwt.sign({ userId }, secret, {
    expiresIn: (process.env.JWT_EXPIRES_IN?.trim() || "7d") as SignOptions["expiresIn"],
  });
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
}) {
  const email = normalizeEmail(input.email);
  const existing = await User.findOne({ email });
  if (existing) {
    const error = new Error("An account with this email already exists.");
    (error as Error & { status: number }).status = 409;
    throw error;
  }

  const passwordHash = await bcrypt.hash(input.password, 12);
  const user = await User.create({
    name: input.name.trim(),
    email,
    passwordHash,
  });

  return publicUser({
    id: user.id as string,
    name: user.name,
    email: user.email,
  });
}

export async function loginUser(input: { email: string; password: string }) {
  const email = normalizeEmail(input.email);
  const user = await User.findOne({ email }).select("+passwordHash name email");

  if (!user) {
    const error = new Error("Invalid email or password.");
    (error as Error & { status: number }).status = 401;
    throw error;
  }

  const matches = await bcrypt.compare(input.password, user.passwordHash);
  if (!matches) {
    const error = new Error("Invalid email or password.");
    (error as Error & { status: number }).status = 401;
    throw error;
  }

  return publicUser({
    id: user.id as string,
    name: user.name,
    email: user.email,
  });
}
