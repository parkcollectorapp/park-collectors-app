type CorsEnvironment = {
  NODE_ENV?: string;
  REPLIT_DOMAINS?: string;
  REPLIT_DEV_DOMAIN?: string;
  POPCORN_APP_URL?: string;
};

const localDevelopmentOrigins = [
  "http://localhost:80",
  "http://127.0.0.1:80",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

function configuredOrigin(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  try {
    const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(candidate);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function configuredCorsOrigins(
  env: CorsEnvironment = process.env,
): Set<string> {
  const origins = new Set<string>();

  const configuredDomains = [
    env.REPLIT_DOMAINS,
    ...(env.NODE_ENV === "production" ? [] : [env.REPLIT_DEV_DOMAIN]),
  ];
  for (const value of configuredDomains) {
    for (const domain of value?.split(",") ?? []) {
      const origin = configuredOrigin(domain);
      if (origin && (env.NODE_ENV !== "production" || origin.startsWith("https://"))) {
        origins.add(origin);
      }
    }
  }

  if (env.POPCORN_APP_URL) {
    const origin = configuredOrigin(env.POPCORN_APP_URL);
    if (origin && (env.NODE_ENV !== "production" || origin.startsWith("https://"))) {
      origins.add(origin);
    }
  }

  if (env.NODE_ENV !== "production") {
    for (const origin of localDevelopmentOrigins) origins.add(origin);
  }

  return origins;
}

export function isAllowedCorsOrigin(
  origin: string | undefined,
  env: CorsEnvironment = process.env,
): boolean {
  // Non-browser clients do not send Origin and do not receive CORS headers.
  if (!origin) return true;

  try {
    const parsedOrigin = new URL(origin);
    return (
      parsedOrigin.origin === origin &&
      configuredCorsOrigins(env).has(parsedOrigin.origin)
    );
  } catch {
    return false;
  }
}
