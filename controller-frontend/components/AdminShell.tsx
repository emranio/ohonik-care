import { Card } from "@ohonik/design-system";
import {
  Activity,
  Apple,
  CreditCard,
  FileText,
  Flag,
  Image,
  ShieldCheck,
  Users,
} from "lucide-react";
import { logoutAction } from "../app/login/actions";
import { requireAdmin } from "../lib/auth";

const links = [
  ["/", "Overview", Activity],
  ["/users/", "Users", Users],
  ["/libraries/", "Libraries", Apple],
  ["/safety-rules/", "Safety rules", ShieldCheck],
  ["/assets/", "Assets", Image],
  ["/content/", "Content", FileText],
  ["/feature-flags/", "Feature flags", Flag],
  ["/payments/", "Payments", CreditCard],
] as const;

export async function AdminShell({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="controller-grid">
      <aside className="border-r border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-[8px] bg-[var(--color-primary)] text-[var(--color-on-primary)]">
            <ShieldCheck />
          </div>
          <div>
            <strong>Ohonik</strong>
            <p className="m-0 text-sm text-[var(--color-muted)]">{admin.name}</p>
          </div>
        </div>
        <nav className="grid gap-1">
          {links.map(([href, label, Icon]) => (
            <a
              key={href}
              href={href}
              className="flex min-h-[44px] items-center gap-3 rounded-[8px] px-3 font-bold text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]"
            >
              <Icon size={18} />
              {label}
            </a>
          ))}
        </nav>
        <form action={logoutAction} className="mt-8">
          <button
            type="submit"
            className="min-h-[44px] w-full rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3 text-left font-bold"
          >
            Sign out
          </button>
        </form>
      </aside>
      <main className="p-8">
        <Card className="min-h-[calc(100vh-64px)] p-6">{children}</Card>
      </main>
    </div>
  );
}
