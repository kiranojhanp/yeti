import { describe, test, expect } from "vitest";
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
} from "../patterns";

function matches(pattern: string, value: string): boolean {
  return new RegExp(pattern).test(value);
}

describe("shared patterns", () => {
  test("email", () => {
    expect(matches(EMAIL_PATTERN, "user@example.com")).toBe(true);
    expect(matches(EMAIL_PATTERN, "not-an-email")).toBe(false);
  });

  test("url", () => {
    expect(matches(URL_PATTERN, "https://example.com/path")).toBe(true);
    expect(matches(URL_PATTERN, "example.com")).toBe(false);
  });

  test("uuid", () => {
    expect(matches(UUID_PATTERN, "550e8400-e29b-41d4-a716-446655440000")).toBe(
      true
    );
    expect(matches(UUID_PATTERN, "550e8400")).toBe(false);
  });

  test("phone", () => {
    expect(matches(PHONE_PATTERN, "+14155552671")).toBe(true);
    expect(matches(PHONE_PATTERN, "phone")).toBe(false);
  });

  test("slug", () => {
    expect(matches(SLUG_PATTERN, "hello-world")).toBe(true);
    expect(matches(SLUG_PATTERN, "Hello World")).toBe(false);
  });

  test("hostname", () => {
    expect(matches(HOSTNAME_PATTERN, "api.example.com")).toBe(true);
    expect(matches(HOSTNAME_PATTERN, "-bad.example.com")).toBe(false);
  });

  test("ipv4", () => {
    expect(matches(IPV4_PATTERN, "192.168.1.1")).toBe(true);
    expect(matches(IPV4_PATTERN, "999.1.1.1")).toBe(false);
  });

  test("ipv6", () => {
    expect(matches(IPV6_PATTERN, "2001:db8::1")).toBe(true);
    expect(matches(IPV6_PATTERN, "::1")).toBe(true);
    expect(matches(IPV6_PATTERN, "2001:db8:::1")).toBe(false);
  });

  test("base64", () => {
    expect(matches(BASE64_PATTERN, "aGVsbG8=")).toBe(true);
    expect(matches(BASE64_PATTERN, "not base64!")).toBe(false);
  });

  test("hex", () => {
    expect(matches(HEX_PATTERN, "deadBEEF")).toBe(true);
    expect(matches(HEX_PATTERN, "xyz")).toBe(false);
  });

  test("semver", () => {
    expect(matches(SEMVER_PATTERN, "1.2.3")).toBe(true);
    expect(matches(SEMVER_PATTERN, "1.2.3-beta.1")).toBe(true);
    expect(matches(SEMVER_PATTERN, "v1.2.3")).toBe(false);
  });
});
