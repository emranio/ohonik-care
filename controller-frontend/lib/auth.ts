import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE } from "./constants";

const apiBase =
  process.env.API_BASE_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8787";

export async function requireAdmin() {
  const token = await getAdminToken();
  if (!token) redirect("/login");

  const response = await fetch(`${apiBase}/v1/admin/me`, {
    cache: "no-store",
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok) redirect("/login");
  return response.json();
}

export async function adminFetch<T>(path: string): Promise<T> {
  const token = await getAdminToken();
  if (!token) redirect("/login");
  const response = await fetch(`${apiBase}${path}`, {
    cache: "no-store",
    headers: { authorization: `Bearer ${token}` },
  });
  if (response.status === 401 || response.status === 403) redirect("/login");
  if (!response.ok) throw new Error(`Admin request failed: ${response.status}`);
  return response.json() as Promise<T>;
}

export async function setAdminSession(token: string) {
  const jar = await cookies();
  jar.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 8 * 60 * 60,
  });
}

export async function clearAdminSession() {
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
}

async function getAdminToken() {
  const jar = await cookies();
  return jar.get(ADMIN_COOKIE)?.value;
}
