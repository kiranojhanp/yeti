import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  BASE64_PATTERN,
  EMAIL_PATTERN,
  HEX_PATTERN,
  HOSTNAME_PATTERN,
  IPV4_PATTERN,
  IPV6_PATTERN,
  PHONE_PATTERN,
  SEMVER_PATTERN,
  SLUG_PATTERN,
  URL_PATTERN,
  UUID_PATTERN,
  WHITESPACE_PATTERN,
} from "@yeti-org/parse";

describe("shared patterns in PostgreSQL", () => {
  it("compile and match the expected values", async () => {
    const db = new PGlite();

    try {
      const cases: [string, string, boolean][] = [
        [EMAIL_PATTERN, "user@example.com", true],
        [EMAIL_PATTERN, "not-an-email", false],
        [URL_PATTERN, "https://example.com", true],
        [URL_PATTERN, "example.com", false],
        [UUID_PATTERN, "550e8400-e29b-41d4-a716-446655440000", true],
        [UUID_PATTERN, "550e8400", false],
        [PHONE_PATTERN, "+14155552671", true],
        [PHONE_PATTERN, "phone", false],
        [SLUG_PATTERN, "hello-world", true],
        [SLUG_PATTERN, "Hello World", false],
        [HOSTNAME_PATTERN, "api.example.com", true],
        [HOSTNAME_PATTERN, "-bad.example.com", false],
        [IPV4_PATTERN, "192.168.1.1", true],
        [IPV4_PATTERN, "999.1.1.1", false],
        [IPV6_PATTERN, "2001:db8::1", true],
        [IPV6_PATTERN, "::1", true],
        [IPV6_PATTERN, "2001:db8:::1", false],
        [BASE64_PATTERN, "aGVsbG8=", true],
        [BASE64_PATTERN, "not base64!", false],
        [HEX_PATTERN, "deadBEEF", true],
        [HEX_PATTERN, "xyz", false],
        [SEMVER_PATTERN, "1.2.3-beta.1", true],
        [SEMVER_PATTERN, "v1.2.3", false],
        [WHITESPACE_PATTERN, "a b", true],
        [WHITESPACE_PATTERN, "ab", false],
      ];

      for (const [pattern, value, expected] of cases) {
        const result = await db.query<{ ok: boolean }>("SELECT $1 ~ $2 AS ok", [
          value,
          pattern,
        ]);
        expect(result.rows[0]?.ok, `${value} against ${pattern}`).toBe(
          expected
        );
      }
    } finally {
      await db.close();
    }
  }, 30_000);
});
