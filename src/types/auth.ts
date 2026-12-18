import type { Role } from "../constants/roles";

export interface AuthPayload {
  username: string;
  role: Role;
}

export interface UserRow {
  username: string;
  password_hash: string;
  role: Role;
}

export interface LoginRequestBody {
  username: string;
  password: string;
  rememberMe?: boolean;
  portal?: "admin" | "employee";
}

export interface MeResponseBody {
  username: string;
  role: "admin" | "employee";
}
