import { describe, expect, test } from "bun:test";
import { DevicePingSchema, ProfileSchema, PushRequestSchema } from "./index";

describe("@ohonik/types", () => {
  test("validates device ping sync payload", () => {
    const parsed = DevicePingSchema.parse({
      id: "00000000-0000-4000-8000-000000000001",
      device_id: "web-test",
      note: "hello",
      updated_at: new Date().toISOString(),
      version: 1,
      _deleted: false,
    });
    expect(parsed.note).toBe("hello");
  });

  test("rejects invalid profile age", () => {
    expect(() => ProfileSchema.parse({ age: 8 })).toThrow();
  });

  test("validates push request", () => {
    const parsed = PushRequestSchema.parse({
      device_id: "web-test",
      ops: [
        {
          op_id: "op-1",
          entity: "device_pings",
          entity_id: "00000000-0000-4000-8000-000000000001",
          op: "upsert",
          payload: { note: "ok" },
          client_updated_at: new Date().toISOString(),
        },
      ],
    });
    expect(parsed.ops).toHaveLength(1);
  });
});
