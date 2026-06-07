import type { Profile, SafetyEvaluation } from "@ohonik/types";

const medicalReviewReasons: Record<string, string> = {
  pregnancy: "Pregnancy needs clinician-confirmed nutrition and movement boundaries.",
  ckd: "Kidney disease needs individualized protein, sodium, potassium, and fluid guidance.",
  heart_disease: "Heart disease needs exercise intensity limits confirmed by a clinician.",
  diabetes_uncontrolled: "Uncontrolled diabetes needs medication-aware meal planning.",
  hypertension_severe: "Severe hypertension needs lower-strain exercise and sodium control.",
  eating_disorder_history:
    "Eating-disorder history makes calorie targets unsafe without care-team input.",
  under_18: "Under-18 users need guardian and clinician-guided targets.",
};

const urgentBlocks: Record<string, string> = {
  chest_pain_recent: "Recent chest pain needs urgent medical review before exercise planning.",
  fainting_recent: "Recent fainting needs medical review before exercise planning.",
  severe_shortness_breath: "Severe breathlessness needs medical review before activity changes.",
  heart_disease_unstable: "Unstable heart disease needs clinician clearance before exercise.",
  stroke_recent: "Recent stroke needs rehabilitation guidance, not generic workouts.",
  pregnancy_complication: "Pregnancy complications need clinician-led planning.",
};

const blockedActionsByCondition: Record<string, string[]> = {
  pregnancy: ["calorie_deficit", "high_impact_exercise", "supine_core_work"],
  ckd: ["high_protein_targets", "high_potassium_mineral_advice"],
  heart_disease: ["high_intensity_intervals", "max_heart_rate_targets"],
  diabetes_uncontrolled: ["fasting_meal_skips", "unmonitored_high_intensity_exercise"],
  hypertension_severe: ["high_strain_exercise", "heavy_overhead_lifting", "high_sodium_meals"],
  knee_pain: ["jumping", "deep_squats"],
  eating_disorder_history: ["weight_loss_targets", "calorie_deficit"],
};

export function evaluateSafety(
  profile: Profile,
  draft: Record<string, unknown>,
): SafetyEvaluation & { draft: Record<string, unknown> } {
  const conditions = new Set(profile.conditions ?? []);
  if (profile.age && profile.age < 18) conditions.add("under_18");

  const reviewReasons: string[] = [...conditions]
    .filter((code) => medicalReviewReasons[code])
    .map((code) => medicalReviewReasons[code] as string);
  const hardBlocks: string[] = [...conditions]
    .filter((code) => urgentBlocks[code])
    .map((code) => urgentBlocks[code] as string);
  const blockedActions = [
    ...new Set([...conditions].flatMap((code) => blockedActionsByCondition[code] ?? [])),
  ];
  const conservativeMode = profile.conservativeMode || reviewReasons.length > 0;
  const violations: string[] = [];
  const adjustments: string[] = [];

  if ((profile.allergies ?? []).length > 0) {
    adjustments.push(`Excluded hard allergens: ${profile.allergies.join(", ")}`);
  }

  if (profile.goal === "lose_weight" && profile.weightKg && profile.weightKg < 45) {
    violations.push("Weight too low for deficit plan");
  }

  if (conditions.has("under_18") && profile.goal === "lose_weight") {
    violations.push("Under-18 weight-loss plans require clinician supervision");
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

  if (conditions.has("diabetes_uncontrolled")) {
    adjustments.push("Kept meals regular and avoided fasting-style recommendations");
  }

  if (conditions.has("heart_disease")) {
    adjustments.push("Limited exercise intensity to easy conversational effort");
  }

  if (conditions.has("eating_disorder_history")) {
    adjustments.push("Removed calorie-deficit targets and weight-focused coaching");
  }

  const outcome: SafetyEvaluation["outcome"] =
    hardBlocks.length > 0
      ? "blocked"
      : violations.length > 0
        ? "fallback"
        : adjustments.length > 0 || reviewReasons.length > 0
          ? "pass_adjusted"
          : "pass";
  return {
    outcome,
    conservativeMode,
    requiresDoctorConfirm: conservativeMode,
    violations: [...hardBlocks, ...violations],
    adjustments,
    blockedActions,
    medicalReviewReasons: reviewReasons,
    disclaimer:
      "This is wellness guidance, not medical diagnosis. Seek urgent care for chest pain, fainting, severe breathlessness, or severe symptoms.",
    draft,
  };
}
