import { AdminShell } from "./AdminShell";

export function Placeholder({ title, copy }: { title: string; copy: string }) {
  return (
    <AdminShell>
      <p className="m-0 mb-1 text-sm font-black uppercase tracking-[0.08em] text-[var(--color-primary)]">
        Controller
      </p>
      <h1 className="m-0 mb-4 text-4xl font-black">{title}</h1>
      <p className="max-w-[680px] text-lg text-[var(--color-muted)]">{copy}</p>
      <div className="mt-6 rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-5">
        <strong>API-backed module scaffolded</strong>
        <p className="mb-0 text-[var(--color-muted)]">
          Protected server-rendered module ready; real mutation forms attach to `/v1/admin/*`
          endpoints.
        </p>
      </div>
    </AdminShell>
  );
}
