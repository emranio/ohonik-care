import { closeDb, sql } from "./client";

const foods = [
  ["Plain rice", "ভাত", "grain", 210, 4, 45, 0.4, [], "economy"],
  ["Masoor dal", "মসুর ডাল", "protein", 180, 12, 28, 2, [], "economy"],
  ["Grilled rui fish", "রুই মাছ", "protein", 220, 30, 0, 9, ["fish"], "standard"],
  ["Boiled egg", "ডিম", "protein", 78, 6, 1, 5, ["egg"], "economy"],
  ["Mixed vegetables", "সবজি", "vegetable", 95, 4, 18, 2, [], "economy"],
  ["Plain yogurt", "দই", "dairy", 120, 8, 12, 4, ["dairy"], "standard"],
  ["Chicken curry light", "মুরগি", "protein", 260, 28, 4, 12, [], "standard"],
  ["Seasonal fruit", "ফল", "fruit", 90, 1, 22, 0, [], "economy"],
] as const;

for (const food of foods) {
  await sql`
    insert into food_library
      (name_en, name_bn, category, calories, protein, carbs, fat, allergens, budget_tier, prompt)
    select ${food[0]}, ${food[1]}, ${food[2]}, ${food[3]}, ${food[4]}, ${food[5]}, ${food[6]},
      ${sql.json(food[7])}, ${food[8]}, ${sql.json({ style: "bright Bangladeshi home meal", subject: food[0] })}
    where not exists (select 1 from food_library where name_en = ${food[0]})
  `;
}

const exercises = [
  ["Chair squat", "easy", 8, ["legs", "glutes"], ["knee_pain_severe"], ["chair"]],
  ["Wall push-up", "easy", 6, ["chest", "arms"], [], ["wall"]],
  ["Towel row", "moderate", 8, ["back", "arms"], ["shoulder_injury"], ["towel"]],
  ["Step march", "easy", 10, ["cardio"], ["heart_disease_unstable"], ["stairs optional"]],
  ["Dead bug", "easy", 7, ["core"], ["pregnancy_late"], ["mat"]],
  [
    "Bottle shoulder press",
    "moderate",
    8,
    ["shoulders"],
    ["hypertension_severe"],
    ["water bottles"],
  ],
] as const;

for (const exercise of exercises) {
  await sql`
    insert into exercise_library
      (name_en, difficulty, minutes, muscles, contraindications, equipment, prompt)
    select ${exercise[0]}, ${exercise[1]}, ${exercise[2]}, ${sql.json(exercise[3])},
      ${sql.json(exercise[4])}, ${sql.json(exercise[5])},
      ${sql.json({ style: "safe no-equipment exercise demo", subject: exercise[0] })}
    where not exists (select 1 from exercise_library where name_en = ${exercise[0]})
  `;
}

await sql`
  insert into feature_flags (key, enabled, description)
  values
    ('community', true, 'Community and challenges'),
    ('payments', true, 'Freemium checkout'),
    ('coach_sessions', false, 'Human coach escalation')
  on conflict (key) do update set enabled = excluded.enabled, updated_at = now()
`;

await sql`
  insert into community_posts (author_name, body)
  select 'Ohonik Coach', 'Small consistent actions beat extreme plans. Keep meals familiar and portions honest.'
  where not exists (select 1 from community_posts where author_name = 'Ohonik Coach')
`;

console.log("Database seeded");
await closeDb();
