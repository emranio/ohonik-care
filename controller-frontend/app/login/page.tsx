import { ShieldCheck } from "lucide-react";
import { loginAction } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center bg-[var(--color-bg)] p-6">
      <form
        action={loginAction}
        className="oc-card grid w-full max-w-[420px] gap-4 p-6"
        autoComplete="off"
      >
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-[8px] bg-[var(--color-primary)] text-[var(--color-on-primary)]">
            <ShieldCheck />
          </div>
          <div>
            <h1 className="m-0 text-2xl font-black">Ohonik Controller</h1>
            <p className="m-0 text-sm text-[var(--color-muted)]">Admin sign in</p>
          </div>
        </div>
        {params.error ? (
          <div className="rounded-[8px] bg-[var(--warning-100)] p-3 text-sm font-bold text-[var(--warning-600)]">
            Admin sign in failed.
          </div>
        ) : null}
        <label className="grid gap-1 font-bold">
          Phone
          <input
            className="min-h-[44px] rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3"
            name="phone"
            type="tel"
            required
          />
        </label>
        <label className="grid gap-1 font-bold">
          Password
          <input
            className="min-h-[44px] rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3"
            name="password"
            type="password"
            required
          />
        </label>
        <button className="oc-button oc-button--primary" type="submit">
          Sign in
        </button>
      </form>
    </main>
  );
}
