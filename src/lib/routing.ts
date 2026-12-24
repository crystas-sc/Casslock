export type View = "vault" | "new-file" | "add-cred" | "settings";

export type AppRoute =
  | "/"
  | "/file"
  | "/file/credential"
  | "/file/credential/edit"
  | "/file/add-credential"
  | "/new-file"
  | "/settings";

export const VALID_ROUTES = new Set<AppRoute>([
  "/",
  "/file",
  "/file/credential",
  "/file/credential/edit",
  "/file/add-credential",
  "/new-file",
  "/settings"
]);

export const ROUTE_DEPTH: Record<AppRoute, number> = {
  "/": 0,
  "/file": 1,
  "/new-file": 1,
  "/settings": 1,
  "/file/credential": 2,
  "/file/add-credential": 2,
  "/file/credential/edit": 3
};

export function parseRoute(value: unknown): AppRoute {
  if (typeof value === "string" && VALID_ROUTES.has(value as AppRoute)) {
    return value as AppRoute;
  }
  return "/";
}

export function getHashRoute(): AppRoute {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  return parseRoute(raw);
}
