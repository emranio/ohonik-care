import { describe, expect, test } from "bun:test";
import { evaluateSafety } from "./engine";

describe("safety engine", () => {
  test("blocks urgent symptoms before plan generation", () => {
    const result = evaluateSafety(
      {
        age: 42,
        conditions: ["chest_pain_recent"],
        allergies: [],
        foodLikes: [],
        foodDislikes: [],
        homeObjects: [],
        conservativeMode: false,
      },
      {},
    );

    expect(result.outcome).toBe("blocked");
    expect(result.violations.join(" ")).toContain("chest pain");
  });

  test("requires clinician confirmation and removes unsafe actions for hypertension", () => {
    const result = evaluateSafety(
      {
        age: 34,
        conditions: ["hypertension_severe"],
        allergies: ["fish"],
        foodLikes: [],
        foodDislikes: [],
        homeObjects: [],
        conservativeMode: false,
      },
      {},
    );

    expect(result.outcome).toBe("pass_adjusted");
    expect(result.requiresDoctorConfirm).toBe(true);
    expect(result.blockedActions).toContain("high_strain_exercise");
    expect(result.adjustments.join(" ")).toContain("fish");
  });
});
