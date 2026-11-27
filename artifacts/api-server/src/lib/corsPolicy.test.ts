import assert from "node:assert/strict";
import test from "node:test";
import { configuredCorsOrigins, isAllowedCorsOrigin } from "./corsPolicy";

test("CORS allows configured Replit and app origins only", () => {
  const env = {
    NODE_ENV: "production",
    REPLIT_DOMAINS: "collectors.replit.app, members.example.com",
    REPLIT_DEV_DOMAIN: "preview.replit.dev",
    POPCORN_APP_URL: "https://buckets.example.com/app",
  };

  assert.deepEqual(
    [...configuredCorsOrigins(env)].sort(),
    [
      "https://buckets.example.com",
      "https://collectors.replit.app",
      "https://members.example.com",
    ],
  );
  assert.equal(isAllowedCorsOrigin("https://collectors.replit.app", env), true);
  assert.equal(isAllowedCorsOrigin("https://buckets.example.com", env), true);
  assert.equal(isAllowedCorsOrigin("https://attacker.example", env), false);
  assert.equal(isAllowedCorsOrigin("http://collectors.replit.app", env), false);
  assert.equal(isAllowedCorsOrigin("https://preview.replit.dev", env), false);
});

test("CORS rejects malformed and opaque origins", () => {
  const env = { NODE_ENV: "production", REPLIT_DOMAINS: "collectors.replit.app" };

  assert.equal(isAllowedCorsOrigin("null", env), false);
  assert.equal(isAllowedCorsOrigin("https://collectors.replit.app/path", env), false);
});

test("CORS permits no-Origin clients and localhost only outside production", () => {
  assert.equal(isAllowedCorsOrigin(undefined, { NODE_ENV: "production" }), true);
  assert.equal(
    isAllowedCorsOrigin("http://localhost:5173", { NODE_ENV: "development" }),
    true,
  );
  assert.equal(
    isAllowedCorsOrigin("http://localhost:5173", { NODE_ENV: "production" }),
    false,
  );
  assert.equal(
    isAllowedCorsOrigin(
      "https://preview.replit.dev",
      { NODE_ENV: "development", REPLIT_DEV_DOMAIN: "preview.replit.dev" },
    ),
    true,
  );
  assert.deepEqual(
    [...configuredCorsOrigins({ NODE_ENV: "production", POPCORN_APP_URL: "http://localhost:8080" })],
    [],
  );
});
