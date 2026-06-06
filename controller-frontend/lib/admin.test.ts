import { describe, expect, test } from "vitest";

describe("controller frontend", () => {
  test("smoke", () => {
    expect("Ohonik Controller").toContain("Controller");
  });
});
