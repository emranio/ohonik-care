import { describe, expect, test } from "bun:test";
import { app } from "./app";

describe("server", () => {
  test("health", async () => {
    const response = await app.request("/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true });
  });

  test("admin overview requires auth", async () => {
    const response = await app.request("/v1/admin/overview");
    expect(response.status).toBe(401);
  });
});
