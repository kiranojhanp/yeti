import type { Attribute } from "./types";

export interface ParsedAttributeParams {
  /** Positional values such as columns, references, or a check expression. */
  positional: string[];
  /** Named options such as `name: 'users_email_key'` or `type: hash`. */
  options: Record<string, string>;
}

const OPTION_PATTERN = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([\s\S]*)$/;

/**
 * Split an attribute's parameters into positional values and named options.
 *
 * The parser marks option params with the `keyValue` kind. Hand-built and older
 * ASTs may omit `paramKinds`, so fall back to the `key: value` shape.
 */
export function splitAttributeParams(attr: Attribute): ParsedAttributeParams {
  const positional: string[] = [];
  const options: Record<string, string> = {};

  attr.params.forEach((param, index) => {
    const kind = attr.paramKinds?.[index];
    const looksLikeOption = OPTION_PATTERN.test(param);
    const isOption =
      kind === "keyValue" || (kind === undefined && looksLikeOption);

    if (!isOption) {
      positional.push(param);
      return;
    }

    const match = param.match(OPTION_PATTERN);
    if (match) {
      options[match[1].toLowerCase()] = match[2].trim();
    }
  });

  return { positional, options };
}

export function attributeOption(
  attr: Attribute,
  name: string
): string | undefined {
  return splitAttributeParams(attr).options[name.toLowerCase()];
}
