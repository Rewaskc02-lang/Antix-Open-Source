import * as Sentry from "@sentry/node";

interface MonitoringEvent {
  request?: Record<string, unknown>;
  user?: Record<string, unknown>;
  extra?: Record<string, unknown>;
  breadcrumbs?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

let enabled = false;

export function initializeRelayMonitoring(
  environment: NodeJS.ProcessEnv,
): boolean {
  const dsn = environment.SENTRY_DSN;
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment:
      environment.VERCEL_ENV ?? environment.NODE_ENV ?? "development",
    release: environment.VERCEL_GIT_COMMIT_SHA,
    tracesSampleRate: monitoringSampleRate(
      environment.SENTRY_TRACES_SAMPLE_RATE,
    ),
    beforeSend(event) {
      return sanitizeMonitoringEvent(
        event as unknown as MonitoringEvent,
      ) as unknown as typeof event;
    },
  });
  enabled = true;
  return true;
}

export function captureRelayException(
  error: unknown,
  context: { readonly requestId: string; readonly route: string },
): void {
  if (!enabled) return;
  Sentry.captureException(error, {
    tags: { requestId: context.requestId, route: context.route },
  });
}

export function monitoringSampleRate(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : 0;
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
