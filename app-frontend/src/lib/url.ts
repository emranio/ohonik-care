import { useCallback, useMemo, useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function snapshot() {
  return window.location.hash || "#/";
}

export function parseHash(hash = snapshot()) {
  const clean = hash.replace(/^#/, "") || "/";
  const [path, search = ""] = clean.split("?");
  return {
    path: path || "/",
    params: new URLSearchParams(search),
  };
}

export function useHashRoute() {
  const hash = useSyncExternalStore(subscribe, snapshot, () => "#/");
  return useMemo(() => parseHash(hash), [hash]);
}

export function navigate(
  path: string,
  params?: Record<string, string | null | undefined>,
  replace = false,
) {
  const url = new URL(path.startsWith("#") ? path.slice(1) : path, "http://local");
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value == null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  const next = `#${url.pathname}${url.search}`;
  if (replace) window.location.replace(next);
  else window.location.hash = next;
}

export function useUrlState() {
  const route = useHashRoute();
  const set = useCallback(
    (patch: Record<string, string | null | undefined>, policy: "push" | "replace" = "push") => {
      const params = new URLSearchParams(route.params);
      for (const [key, value] of Object.entries(patch)) {
        if (value == null) params.delete(key);
        else params.set(key, value);
      }
      const next = `#${route.path}${params.toString() ? `?${params}` : ""}`;
      if (policy === "replace") window.location.replace(next);
      else window.location.hash = next;
    },
    [route],
  );
  return { ...route, set };
}
