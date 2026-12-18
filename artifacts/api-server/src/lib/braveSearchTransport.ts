import { logger } from "./logger";

/**
 * Direct Brave Search API transport.
 *
 * Replaces the Replit connector proxy (`connectors.proxy("brave", ...)`)
 * that previously called Brave through Replit's hosted connector. This
 * calls the Brave Web Search API directly using the BRAVE_API_KEY
 * environment variable (sent as the X-Subscription-Token header), so it
 * works on any host.
 *
 * The resolved value is the raw fetch `Response`, matching the shape the
 * previous proxy returned, so callers keep their existing handling of
 * `.ok`, `.status`, and `.json()`.
 *
 * If BRAVE_API_KEY is not configured, this logs a warning and resolves a
 * synthetic 503 response instead of throwing, so callers degrade through
 * their normal HTTP-error paths.
 */

const BRAVE_API_BASE_URL = "https://api.search.brave.com";

export function isBraveSearchConfigured(): boolean {
  return Boolean(process.env.BRAVE_API_KEY?.trim());
}

export async function proxyBraveSearch(
  path: string,
  options: { method?: string } = {},
): Promise<Response> {
  const apiKey = process.env.BRAVE_API_KEY?.trim();
  if (!apiKey) {
    logger.warn(
      { path },
      "BRAVE_API_KEY is not configured; skipping Brave search and returning 503.",
    );
    return new Response(
      JSON.stringify({
        message: "BRAVE_API_KEY is not configured on this host.",
      }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }

  return fetch(`${BRAVE_API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/json",
      "Accept-Encoding": "gzip",
      "X-Subscription-Token": apiKey,
    },
  });
}
