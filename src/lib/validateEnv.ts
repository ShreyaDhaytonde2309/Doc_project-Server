import { REQUIRED_ENV_VARS } from "../constants/env";

export function validateEnv(): void {
  const missing = REQUIRED_ENV_VARS.filter(
    (name) => !process.env[name] || process.env[name]!.trim() === ""
  );

  if (missing.length > 0) {
    console.error(
      `Missing required environment variable(s): ${missing.join(", ")}. Check your .env file.`
    );
    process.exit(1);
  }
}
