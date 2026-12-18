import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REQUIRED_ENV_VARS } from "../../src/constants/env";

import { validateEnv } from "../../src/lib/validateEnv";

describe("validateEnv", () => {
   beforeEach(() => {
    vi.clearAllMocks();

    process.env.OPENAI_API_KEY = "test-api-key";
    process.env.CHROMA_URL = "http://localhost:8000";
    process.env.FRONTEND_ORIGIN = "http://localhost:3000";
    process.env.PORT = "4000";
    process.env.JWT_SECRET = "test-jwt-secret";
    process.env.ADMIN_USERNAME = "admin";
    process.env.ADMIN_PASSWORD = "admin123";
    process.env.EMPLOYEE_USERNAME = "employee";
    process.env.EMPLOYEE_PASSWORD = "employee123";
   });

   afterEach(() =>{
    vi.resetAllMocks();
   });

   it("should not exit when all required enviroment variable are present", ()=> {
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    
    validateEnv();
    expect(exitSpy).not.toHaveBeenCalled();
   });

   it("should exit with code 1 when OPENAI_API_KEY is missing", () => {
    delete process.env.OPENAI_API_KEY;

     const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

     validateEnv();

     expect(exitSpy).toHaveBeenCalledWith(1);
   });

   it("should exit with code 1 when CHROMA_URL is missing", () => {
    delete process.env.CHROMA_URL;

     const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

     validateEnv();

     expect(exitSpy).toHaveBeenCalledWith(1);
   });

   it("should exit with code 1 when FRONTEND_ORIGIN is missing", () => {
    delete process.env.FRONTEND_ORIGIN;

     const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

     validateEnv();

     expect(exitSpy).toHaveBeenCalledWith(1);
   });

   it("should exit with code 1 when PORT is missing", () => {
    delete process.env.PORT;

     const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

     validateEnv();

     expect(exitSpy).toHaveBeenCalledWith(1);
   });

   it("should exit when an Enviroment variable is missing", () => {
    process.env.OPENAI_API_KEY = "";

    const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    validateEnv();

    expect(exitSpy).toHaveBeenCalledWith(1);

   });

   it("should exit when an Enviroment variable contains only whitespace", () => {
    process.env.CHROMA_URL = "    ";

    const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    validateEnv();

    expect(exitSpy).toHaveBeenCalledWith(1);
   });

   it("should report all missing environment variables", () => {
    delete process.env.OPENAI_API_KEY;
    delete process.env.CHROMA_URL;
    delete process.env.PORT;

    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation(() => undefined as never);

    validateEnv();

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Missing required environment variable(s): OPENAI_API_KEY, CHROMA_URL, PORT. Check your .env file."
    );
  });

  it("should report all missing environment variables including auth vars", () => {
    delete process.env.JWT_SECRET;
    delete process.env.ADMIN_USERNAME;

    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation(() => undefined as never);

    validateEnv();

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Missing required environment variable(s): JWT_SECRET, ADMIN_USERNAME. Check your .env file."
    );

    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it.each(REQUIRED_ENV_VARS)(
    "should exit with code 1 when %s is missing",
    (varName) => {
      delete process.env[varName];

      const exitSpy = vi
        .spyOn(process, "exit")
        .mockImplementation(() => undefined as never);

      validateEnv();

      expect(exitSpy).toHaveBeenCalledWith(1);
    }
  );

  it.each(REQUIRED_ENV_VARS)(
    "should exit with code 1 when %s is an empty string",
    (varName) => {
      process.env[varName] = "";

      const exitSpy = vi
        .spyOn(process, "exit")
        .mockImplementation(() => undefined as never);

      validateEnv();

      expect(exitSpy).toHaveBeenCalledWith(1);
    }
  );

  it.each(REQUIRED_ENV_VARS)(
    "should exit with code 1 when %s contains only whitespace",
    (varName) => {
      process.env[varName] = "   ";

      const exitSpy = vi
        .spyOn(process, "exit")
        .mockImplementation(() => undefined as never);

      validateEnv();

      expect(exitSpy).toHaveBeenCalledWith(1);
    }
  );
});