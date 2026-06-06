import { describe, expect, test } from "vitest";
import { parseHash } from "./url";

describe("hash URL state", () => {
  test("parses hash path and query params", () => {
    const route = parseHash("#/intake?step=health&section=conditions");
    expect(route.path).toBe("/intake");
    expect(route.params.get("step")).toBe("health");
  });
});
