import ipRegex from "ip-regex";

/**
 * Patterns shared by TypeScript/Zod generation and SQL CHECK generation.
 * Keep these compatible with JavaScript, PostgreSQL ARE, and MySQL ICU:
 * avoid lookaheads, lookbehinds, and backreferences.
 */
export const EMAIL_PATTERN = "^[^@]+@[^@]+[.][^@]+$";
export const URL_PATTERN = "^[A-Za-z][A-Za-z0-9+.-]*://.+$";
export const UUID_PATTERN =
  "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$";
export const PHONE_PATTERN = "^[+]?[1-9][0-9]{1,14}$";
export const SLUG_PATTERN = "^[a-z0-9]+(-[a-z0-9]+)*$";
export const HOSTNAME_PATTERN =
  "^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?([.][A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$";
export const IPV4_PATTERN = ipRegex.v4({ exact: true }).source;
export const IPV6_PATTERN = ipRegex.v6({ exact: true }).source;
export const BASE64_PATTERN = "^[A-Za-z0-9+/]*={0,2}$";
export const HEX_PATTERN = "^[0-9a-fA-F]*$";
export const SEMVER_PATTERN =
  "^(0|[1-9][0-9]*)[.](0|[1-9][0-9]*)[.](0|[1-9][0-9]*)(-[0-9A-Za-z-]+([.][0-9A-Za-z-]+)*)?([+][0-9A-Za-z-]+([.][0-9A-Za-z-]+)*)?$";
export const WHITESPACE_PATTERN = "[ \\t\\r\\n]";
