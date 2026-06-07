import { describe, expect, test } from "bun:test";
import { cn } from "./index.tsx";

describe("@ohonik/design-system", () => {
  test("cn joins truthy class names", () => {
    expect(cn("a", false, "b")).toBe("a b");
  });
});
