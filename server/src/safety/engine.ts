import type { Profile } from "@ohonik/types";

const redFlags = new Set([
  "pregnancy",
  "ckd",
  "heart_disease",
  "diabetes_uncontrolled",
  "hypertension_severe",
  "eating_disorder_history",
  "under_18",
]);

export function evaluateSafety(profile: Profile, draft: Record<string, unknown>) {
  const conditions = new Set(profile.conditions ?? []);
  const conservativeMode =
    profile.conservativeMode || [...conditions].some((code) => redFlags.has(code));
  const violations: string[] = [];
  const adjustments: string[] = [];

  if ((profile.allergies ?? []).length > 0) {
    adjustments.push(`Excluded hard allergens: ${profile.allergies.join(", ")}`);
  }

  if (profile.goal === "lose_weight" && profile.weightKg && profile.weightKg < 45) {
    violations.push("Weight too low for deficit plan");
  }

  if (conditions.has("hypertension_severe")) {
    adjustments.push("Applied lower-salt meal guidance and removed high-strain exercise");
  }

  if (conditions.has("ckd")) {
    adjustments.push("Applied conservative protein and mineral guidance");
  }

  if (conditions.has("pregnancy")) {
    adjustments.push("Disabled deficit target and selected pregnancy-gentle movements");
  }

  const outcome =
    violations.length > 0 ? "fallback" : adjustments.length > 0 ? "pass_adjusted" : "pass";
  return {
    outcome,
    conservativeMode,
    requiresDoctorConfirm: conservativeMode,
    violations,
    adjustments,
    draft,
  };
}
