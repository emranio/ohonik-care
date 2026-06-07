"use server";

import { redirect } from "next/navigation";
import { clearAdminSession, setAdminSession } from "../../lib/auth";

const apiBase =
  process.env.API_BASE_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8787";

export async function loginAction(formData: FormData) {
  const phone = String(formData.get("phone") ?? "");
  const password = String(formData.get("password") ?? "");

  const response = await fetch(`${apiBase}/v1/admin/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone, password }),
    cache: "no-store",
  }).catch(() => null);

  if (!response?.ok) redirect("/login?error=1");
  const body = (await response.json()) as { accessToken: string };
  await setAdminSession(body.accessToken);
  redirect("/");
}

export async function logoutAction() {
  await clearAdminSession();
  redirect("/login");
}
