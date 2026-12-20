import * as Sentry from "@sentry/react";

interface MonitoringEvent {
  request?: Record<string, unknown>;
  user?: Record<string, unknown>;
  extra?: Record<string, unknown>;
  breadcrumbs?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

let enabled = false;

export function initializeWebMonitoring(environment: ImportMetaEnv): boolean {
  const dsn = environment.VITE_SENTRY_DSN;
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment: environment.MODE,
    release: environment.VITE_VERCEL_GIT_COMMIT_SHA,
    tracesSampleRate: 0,
    beforeSend(event) {
      return sanitizeMonitoringEvent(
        event as unknown as MonitoringEvent,
      ) as unknown as typeof event;
    },
  });
  enabled = true;
  return true;
}

export function captureWebException(error: unknown): void {
  if (enabled) Sentry.captureException(error);
}

export function sanitizeMonitoringEvent<T extends MonitoringEvent>(
  event: T,
): T {
  const sanitized = { ...event };
  delete sanitized.user;
  delete sanitized.extra;
  if (sanitized.request) {
    sanitized.request = {
      ...(typeof sanitized.request.url === "string"
        ? { url: safePath(sanitized.request.url) }
        : {}),
    };
  }
  if (sanitized.breadcrumbs) {
    sanitized.breadcrumbs = sanitized.breadcrumbs.map((breadcrumb) => {
      const item = { ...breadcrumb };
      delete item.data;
      return item;
    });
  }
  return sanitized;
}

function safePath(raw: string): string {
  try {
    return new URL(raw, "https://antix.invalid").pathname;
  } catch {
    return "/invalid-url";
  }
}
