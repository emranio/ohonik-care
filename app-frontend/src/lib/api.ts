import { createApiClient } from "@ohonik/api-client";

export function getDeviceId() {
  const existing = localStorage.getItem("ohonik.deviceId");
  if (existing) return existing;
  const next = crypto.randomUUID();
  localStorage.setItem("ohonik.deviceId", next);
  return next;
}

export const api = createApiClient({
  baseUrl: import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8787",
  getToken: () => localStorage.getItem("ohonik.token"),
  getDeviceId,
  getLocale: () => localStorage.getItem("ohonik.locale") ?? "en",
});
