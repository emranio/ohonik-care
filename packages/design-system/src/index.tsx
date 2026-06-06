import { clsx } from "clsx";
import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { forwardRef } from "react";

export function cn(...values: Array<string | false | null | undefined>) {
  return clsx(values);
}

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" }
>(function Button({ className, variant = "primary", ...props }, ref) {
  return (
    <button ref={ref} className={cn("oc-button", `oc-button--${variant}`, className)} {...props} />
  );
});

export const Card = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function Card(
  { className, ...props },
  ref,
) {
  return <div ref={ref} className={cn("oc-card", className)} {...props} />;
});

export function Badge({
  tone = "primary",
  children,
}: {
  tone?: "primary" | "info" | "warning" | "danger";
  children: ReactNode;
}) {
  return <span className={`oc-badge oc-badge--${tone}`}>{children}</span>;
}

export function SafetyBanner({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "warning" | "danger";
}) {
  const Icon = tone === "danger" ? AlertTriangle : tone === "warning" ? ShieldCheck : CheckCircle2;
  return (
    <div className={`oc-safety oc-safety--${tone}`}>
      <Icon aria-hidden="true" size={18} />
      <span>{children}</span>
    </div>
  );
}

export function Spinner() {
  return <Loader2 className="oc-spin" aria-label="Loading" size={18} />;
}

export function PlaceholderAsset({
  label,
  kind = "image",
  prompt,
  ratio = "16 / 9",
}: {
  label: string;
  kind?: "image" | "video";
  prompt?: Record<string, unknown>;
  ratio?: string;
}) {
  return (
    <div
      className="oc-placeholder"
      role="img"
      aria-label={`${kind}: ${label}`}
      style={{ aspectRatio: ratio }}
    >
      <div>
        <ShieldCheck aria-hidden="true" />
        <strong>{label}</strong>
        <small>{String(prompt?.style ?? "asset prompt ready")}</small>
      </div>
    </div>
  );
}

export function ThemeScript() {
  return `
    (() => {
      const pref = localStorage.getItem("ohonik.theme") || "system";
      const dark = pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    })();
  `;
}
