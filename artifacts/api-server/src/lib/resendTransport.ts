import { logger } from "./logger";

/**
 * Direct Resend email transport.
 *
 * Replaces the Replit connector proxy (`connectors.proxy("resend", ...)`)
 * that previously sent email through Replit's hosted connector. This calls
 * the Resend REST API directly using the RESEND_API_KEY environment
 * variable, so it works on any host.
 *
 * The resolved value is the raw fetch `Response`, matching the shape the
 * previous proxy returned, so callers keep their existing handling of
 * `.ok`, `.status`, and `.json()`.
 *
 * If RESEND_API_KEY is not configured, this logs a warning and resolves a
 * synthetic 503 response instead of throwing: the server keeps running and
 * each caller follows its normal "provider rejected" path.
 */

export type ResendProxyOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
};

const RESEND_API_BASE_URL = "https://api.resend.com";

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export async function proxyResend(
  path: string,
  options: ResendProxyOptions = {},
): Promise<Response> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    logger.warn(
      { path },
      "RESEND_API_KEY is not configured; skipping email send and returning 503.",
    );
    return new Response(
      JSON.stringify({
        name: "not_configured",
        message: "RESEND_API_KEY is not configured on this host.",
      }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }

  const { body, headers, method } = options;
  return fetch(`${RESEND_API_BASE_URL}${path}`, {
    method: method ?? "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
}
