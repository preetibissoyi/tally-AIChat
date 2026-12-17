import { apiRequest } from "./http";
import type { AuthUser } from "../types/auth";

export function registerUser(input: {
  name: string;
  email: string;
  password: string;
}) {
  return apiRequest<{ success: true; user: AuthUser }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function loginUser(input: { email: string; password: string }) {
  return apiRequest<{ success: true; user: AuthUser }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function logoutUser() {
  return apiRequest<{ success: true }>("/api/auth/logout", {
    method: "POST",
  });
}

export function getCurrentUser() {
  return apiRequest<{ success: true; user: AuthUser }>("/api/auth/me");
}
