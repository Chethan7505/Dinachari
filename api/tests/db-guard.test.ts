import type { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { assertNonBypassRlsRole } from "../src/db.js";

function createMockRoleClient(
  rows: Array<{ rolname: string; rolsuper: boolean; rolbypassrls: boolean }>
): PrismaClient {
  return {
    async $queryRaw() {
      return rows;
    },
  } as unknown as PrismaClient;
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
