import { describe, expect, test } from "bun:test";
import { formatBDT, resources } from "./index";

describe("@ohonik/i18n", () => {
  test("has English common namespace", () => {
    expect(resources.en.common.appName).toBe("Ohonik Care");
  });

  test("formats BDT", () => {
    expect(formatBDT(500, "en")).toContain("500");
  });
});
