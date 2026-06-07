import { describe, expect, test } from "bun:test";
import { ApiError } from "./index";

describe("@ohonik/api-client", () => {
  test("ApiError carries status and code", () => {
    const error = new ApiError(401, "unauthorized", "Authentication required");
    expect(error.status).toBe(401);
    expect(error.code).toBe("unauthorized");
  });
});
