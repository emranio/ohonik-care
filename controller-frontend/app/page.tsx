import { AdminShell } from "../components/AdminShell";

async function getOverview() {
  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8787"}/v1/admin/overview`,
      {
        cache: "no-store",
      },
    );
    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

export default async function Page() {
  const overview = await getOverview();
  const metrics = {
    users: overview?.users ?? 0,
    plans: overview?.plans ?? 0,
    logs: overview?.logs ?? 0,
    foods: overview?.foods ?? 0,
    exercises: overview?.exercises ?? 0,
  };
  const queues = [
    ["Safety review", metrics.plans ? "Plan rules active" : "No active plans"],
    ["Asset backlog", `${metrics.foods + metrics.exercises} library items ready`],
    ["Billing ops", "Free tier active, checkout mocked"],
  ];
  const readiness = [
    ["API", "Ready probe online"],
    ["Database", "Local ohonik_care seeded"],
    ["PWA", "Offline sync harness enabled"],
  ];
  return (
    <AdminShell>
      <p className="m-0 mb-1 text-sm font-black uppercase tracking-[0.08em] text-[var(--color-primary)]">
        Admin
      </p>
      <h1 className="m-0 mb-6 text-4xl font-black">Controller overview</h1>
      <div className="grid gap-4 md:grid-cols-5">
        {[
          ["Users", metrics.users],
          ["Plans", metrics.plans],
          ["Logs", metrics.logs],
          ["Foods", metrics.foods],
          ["Exercises", metrics.exercises],
        ].map(([label, value]) => (
          <div key={label} className="rounded-[8px] bg-[var(--color-surface-2)] p-4">
            <p className="m-0 text-sm font-bold text-[var(--color-muted)]">{label}</p>
            <strong className="text-3xl">{value}</strong>
          </div>
        ))}
      </div>
      <div className="mt-8 grid gap-8 border-t border-[var(--color-border)] pt-6 lg:grid-cols-2">
        <section>
          <h2 className="m-0 mb-3 text-xl font-black">Operational queues</h2>
          <div className="grid gap-3">
            {queues.map(([label, value]) => (
              <div
                key={label}
                className="flex min-h-[54px] items-center justify-between gap-4 border-b border-[var(--color-border)] py-2"
              >
                <strong>{label}</strong>
                <span className="text-right text-sm font-bold text-[var(--color-muted)]">
                  {value}
                </span>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h2 className="m-0 mb-3 text-xl font-black">Release readiness</h2>
          <div className="grid gap-3">
            {readiness.map(([label, value]) => (
              <div
                key={label}
                className="flex min-h-[54px] items-center justify-between gap-4 border-b border-[var(--color-border)] py-2"
              >
                <strong>{label}</strong>
                <span className="text-right text-sm font-bold text-[var(--color-primary)]">
                  {value}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
