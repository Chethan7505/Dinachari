import type { PrismaClient } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { assertNonBypassRlsRole } from "../src/db.js";
import { errorHandler } from "../src/lib/errors.js";

function createMockRoleClient(
  rows: Array<{ rolname: string; rolsuper: boolean; rolbypassrls: boolean }>
): PrismaClient {
  return {
    async $queryRaw() {
      return rows;
    },
  } as unknown as PrismaClient;
}

function createMockResponse() {
  let statusCode = 200;
  let body: unknown = null;
  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

describe("assertNonBypassRlsRole", () => {
  it("refuses to start when current_user has BYPASSRLS (e.g. Neon owner role)", async () => {
    const client = createMockRoleClient([
      { rolname: "neondb_owner", rolsuper: false, rolbypassrls: true },
    ]);

    await expect(assertNonBypassRlsRole(client)).rejects.toThrowError(
      /Refusing to start: database role "neondb_owner" has BYPASSRLS/
    );
  });

  it("refuses to start when current_user is a SUPERUSER", async () => {
    const client = createMockRoleClient([
      { rolname: "postgres", rolsuper: true, rolbypassrls: true },
    ]);

    await expect(assertNonBypassRlsRole(client)).rejects.toThrowError(
      /Refusing to start: database role "postgres" has SUPERUSER and BYPASSRLS/
    );
  });

  it("allows startup when current_user is restricted (NOSUPERUSER NOBYPASSRLS)", async () => {
    const client = createMockRoleClient([
      { rolname: "app_user", rolsuper: false, rolbypassrls: false },
    ]);

    await expect(assertNonBypassRlsRole(client)).resolves.toEqual({
      rolname: "app_user",
      rolsuper: false,
      rolbypassrls: false,
    });
  });
});

describe("errorHandler Prisma resilience", () => {
  it("maps Prisma P2022/P2021 missing column/table errors to 503 SCHEMA_OUTDATED", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const mock = createMockResponse();
    errorHandler(
      Object.assign(new Error("Column does not exist"), { code: "P2022" }),
      {} as Request,
      mock.res,
      (() => {}) as NextFunction
    );
    spy.mockRestore();

    expect(mock.getStatus()).toBe(503);
    expect(mock.getBody()).toMatchObject({
      error: { code: "SCHEMA_OUTDATED" },
    });
  });

  it("maps Prisma P2028 transaction timeout to 503 DB_TIMEOUT", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const mock = createMockResponse();
    errorHandler(
      Object.assign(new Error("Transaction expired"), { code: "P2028" }),
      {} as Request,
      mock.res,
      (() => {}) as NextFunction
    );
    spy.mockRestore();

    expect(mock.getStatus()).toBe(503);
    expect(mock.getBody()).toMatchObject({
      error: { code: "DB_TIMEOUT" },
    });
  });

  it("maps Prisma P1001 unreachable DB to 503 DB_UNAVAILABLE", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const mock = createMockResponse();
    errorHandler(
      Object.assign(new Error("Can't reach database server"), { code: "P1001" }),
      {} as Request,
      mock.res,
      (() => {}) as NextFunction
    );
    spy.mockRestore();

    expect(mock.getStatus()).toBe(503);
    expect(mock.getBody()).toMatchObject({
      error: { code: "DB_UNAVAILABLE" },
    });
  });
});
