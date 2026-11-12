import assert from "node:assert/strict";
import { test } from "node:test";
import { appEmailSender } from "./emailSender";

test("replaces legacy sender branding without changing its verified mailbox", () => {
  assert.equal(appEmailSender("Disney Popcorn Bucket Collectors <alerts@example.com>"),
    "The Park Collectors App <alerts@example.com>");
});

test("accepts an already branded sender or a bare mailbox", () => {
  for (const value of ["The Park Collectors App <alerts@example.com>", " alerts@example.com "]) {
    assert.equal(appEmailSender(value), "The Park Collectors App <alerts@example.com>");
  }
});

test("keeps missing configuration explicit and rejects invalid sender headers", () => {
  assert.equal(appEmailSender(" "), undefined);
  assert.throws(() => appEmailSender("not a mailbox"));
  assert.throws(() => appEmailSender("alerts@example.com\r\nBcc: other@example.com"));
});
