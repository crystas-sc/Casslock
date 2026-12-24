import { useCallback, useEffect, useRef } from "react";
import { getHashRoute, parseRoute, ROUTE_DEPTH, type AppRoute } from "../lib/routing";

interface UseHashRouterOptions {
  currentRoute: AppRoute;
  onRouteFromHistory: (target: AppRoute) => void;
  hasOpenDialog: boolean;
  onDismissDialog: () => void;
}

export function useHashRouter({
  currentRoute,
  onRouteFromHistory,
  hasOpenDialog,
  onDismissDialog
}: UseHashRouterOptions) {
  const lastRouteRef = useRef<AppRoute>("/");
  const isPoppingRef = useRef(false);
  const historyStackDepthRef = useRef(0);

  const onRouteFromHistoryRef = useRef(onRouteFromHistory);
  onRouteFromHistoryRef.current = onRouteFromHistory;

  const hasOpenDialogRef = useRef(hasOpenDialog);
  hasOpenDialogRef.current = hasOpenDialog;

  const onDismissDialogRef = useRef(onDismissDialog);
  onDismissDialogRef.current = onDismissDialog;

  useEffect(() => {
    window.history.replaceState({ route: "/" }, "", "#/");
    lastRouteRef.current = "/";
    historyStackDepthRef.current = 0;

    const onPopState = (event: PopStateEvent) => {
      if (hasOpenDialogRef.current) {
        onDismissDialogRef.current();
      }
      const nextRoute = event.state?.route ? parseRoute(event.state.route) : getHashRoute();
      historyStackDepthRef.current = Math.max(0, historyStackDepthRef.current - 1);
      isPoppingRef.current = true;
      lastRouteRef.current = nextRoute;
      onRouteFromHistoryRef.current(nextRoute);
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (isPoppingRef.current) {
      isPoppingRef.current = false;
      lastRouteRef.current = currentRoute;
      return;
    }
    if (currentRoute === lastRouteRef.current) return;

    const prevDepth = ROUTE_DEPTH[lastRouteRef.current];
    const nextDepth = ROUTE_DEPTH[currentRoute];
    lastRouteRef.current = currentRoute;

    if (currentRoute === "/" && prevDepth > 0 && window.location.hash !== "#/") {
      // Returning to locked root replaces the current entry so Back cannot reopen locked state.
      window.history.replaceState({ route: "/" }, "", "#/");
      historyStackDepthRef.current = 0;
      return;
    }

    if (nextDepth >= prevDepth) {
      window.history.pushState({ route: currentRoute }, "", `#${currentRoute}`);
      historyStackDepthRef.current += 1;
    } else {
      window.history.replaceState({ route: currentRoute }, "", `#${currentRoute}`);
    }
  }, [currentRoute]);

  const replaceRoot = useCallback(() => {
    lastRouteRef.current = "/";
    window.history.replaceState({ route: "/" }, "", "#/");
  }, []);

  const replaceRoute = useCallback((route: AppRoute) => {
    lastRouteRef.current = route;
    window.history.replaceState({ route }, "", `#${route}`);
  }, []);

  const goBackInHistory = useCallback((): boolean => {
    if (historyStackDepthRef.current > 0) {
      window.history.back();
      return true;
    }
    return false;
  }, []);

  return { replaceRoot, replaceRoute, goBackInHistory };
}
