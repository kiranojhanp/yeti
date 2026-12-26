import type { Attribute, Entity, Field } from "@yeti-org/parse";
import {
  BASE64_PATTERN,
  HEX_PATTERN,
  HOSTNAME_PATTERN,
  IPV4_PATTERN,
  IPV6_PATTERN,
  PHONE_PATTERN,
  SEMVER_PATTERN,
  SLUG_PATTERN,
  WHITESPACE_PATTERN,
} from "@yeti-org/parse";

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/_/g, "");
}

function call(method: string, args: string[], message?: string): string {
  const parts = [...args];
  if (message) {
    parts.push(`{ message: ${JSON.stringify(message)} }`);
  }
  return `.${method}(${parts.join(", ")})`;
}

function literal(value: string, kind?: string): string {
  if (kind === "number" || kind === "boolean" || kind === "null") return value;
  return JSON.stringify(value);
}

function attrLiteral(attr: Attribute, index: number): string {
  return literal(
    /* v8 ignore next -- callers only pass existing parameter indexes @preserve */
    attr.params[index] ?? "",
    attr.paramKinds?.[index]
  );
}

function refine(expression: string, message?: string): string {
  const options = message ? `, { message: ${JSON.stringify(message)} }` : "";
  return `.refine((value) => ${expression}${options})`;
}

export function applyValidation(field: Field, base: string): string {
  let result = base;

  for (const attr of field.attributes) {
    result += applyAttribute(attr);
  }

  return result;
}

function applyAttribute(attr: Attribute): string {
  const name = normalizeName(attr.name);
  const params = attr.params;

  switch (name) {
    case "length": {
      const min = params[0];
      const max = params[1];
      const message = params[2];
      if (min === undefined) return "";
      if (max === undefined) return call("min", [min], message);
      return call("min", [min], message) + call("max", [max], message);
    }
    case "min":
      return params[0] === undefined ? "" : call("min", [params[0]], params[1]);
    case "max":
      return params[0] === undefined ? "" : call("max", [params[0]], params[1]);
    case "between": {
      const min = params[0];
      const max = params[1];
      if (min === undefined || max === undefined) return "";
      return call("min", [min], params[2]) + call("max", [max], params[2]);
    }
    case "positive":
      return call("positive", [], params[0]);
    case "negative":
      return call("negative", [], params[0]);
    case "nonnegative":
      return call("nonnegative", [], params[0]);
    case "nonpositive":
      return call("nonpositive", [], params[0]);
    case "int":
      return call("int", [], params[0]);
    case "multipleof":
      return params[0] === undefined
        ? ""
        : call("multipleOf", [params[0]], params[1]);
    case "in": {
      const values = params.map((_, index) => attrLiteral(attr, index));
      return refine(`[${values.join(", ")}].includes(value)`);
    }
    case "notin": {
      const values = params.map((_, index) => attrLiteral(attr, index));
      return refine(`![${values.join(", ")}].includes(value)`);
    }
    case "notblank":
      return refine("value.trim().length > 0", params[0]);
    case "nowhitespace":
      return refine(
        `!new RegExp(${JSON.stringify(WHITESPACE_PATTERN)}).test(value)`,
        params[0]
      );
    case "equals":
      return params[0] === undefined
        ? ""
        : refine(
            `value === ${attrLiteral(attr, 0)}`,
            attr.paramKinds?.[1] === "string" ? params[1] : undefined
          );
    case "minitems":
      return params[0] === undefined ? "" : call("min", [params[0]], params[1]);
    case "maxitems":
      return params[0] === undefined ? "" : call("max", [params[0]], params[1]);
    case "nonempty":
      return call("min", ["1"], params[0]);
    case "past":
      return refine("new Date(value) < new Date()", params[0]);
    case "future":
      return refine("new Date(value) > new Date()", params[0]);
    case "pastorpresent":
      return refine("new Date(value) <= new Date()", params[0]);
    case "futureorpresent":
      return refine("new Date(value) >= new Date()", params[0]);
    case "beforedate":
      return params[0] === undefined
        ? ""
        : refine(
            `new Date(value) < new Date(${JSON.stringify(params[0])})`,
            attr.paramKinds?.[1] === "string" ? params[1] : undefined
          );
    case "afterdate":
      return params[0] === undefined
        ? ""
        : refine(
            `new Date(value) > new Date(${JSON.stringify(params[0])})`,
            attr.paramKinds?.[1] === "string" ? params[1] : undefined
          );
    case "slug":
      return call("regex", [regexPattern(SLUG_PATTERN)], params[0]);
    case "hostname":
      return call("regex", [regexPattern(HOSTNAME_PATTERN)], params[0]);
    case "ipv4":
      return call("regex", [regexPattern(IPV4_PATTERN)], params[0]);
    case "ipv6":
      return call("regex", [regexPattern(IPV6_PATTERN)], params[0]);
    case "base64":
      return call("regex", [regexPattern(BASE64_PATTERN)], params[0]);
    case "hex":
      return call("regex", [regexPattern(HEX_PATTERN)], params[0]);
    case "semver":
      return call("regex", [regexPattern(SEMVER_PATTERN)], params[0]);
    case "json":
      return refine(
        "(() => { try { JSON.parse(value); return true; } catch { return false; } })()",
        params[0]
      );
    case "lowercase":
      return refine("value === value.toLowerCase()", params[0]);
    case "uppercase":
      return refine("value === value.toUpperCase()", params[0]);
    case "email":
      return call("email", [], params[0]);
    case "url":
      return call("url", [], params[0]);
    case "uuid":
      return call("uuid", [], params[0]);
    case "date":
      return call("date", [], params[0]);
    case "time":
      return call("time", [], params[0]);
    case "datetime":
      return call("datetime", [], params[0]);
    case "phone": {
      return call("regex", [regexPattern(PHONE_PATTERN)], params[0]);
    }
    case "regex": {
      const pattern = params[0];
      if (pattern === undefined) return "";
      return call("regex", [regexPattern(pattern)], params[1]);
    }
    case "startswith": {
      const value = params[0];
      if (value === undefined) return "";
      return call("startsWith", [JSON.stringify(value)], params[1]);
    }
    case "endswith": {
      const value = params[0];
      if (value === undefined) return "";
      return call("endsWith", [JSON.stringify(value)], params[1]);
    }
    case "contains": {
      const value = params[0];
      if (value === undefined) return "";
      return call("includes", [JSON.stringify(value)], params[1]);
    }
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      const value = params[0];
      if (value === undefined) return "";
      return call(name, [value], params[1]);
    }
    case "trim":
      return call("trim", []);
    case "lower":
      return call("toLowerCase", []);
    case "upper":
      return call("toUpperCase", []);
    default:
      return "";
  }
}

function regexPattern(pattern: string): string {
  return `new RegExp(${JSON.stringify(pattern)})`;
}

export interface ObjectRefinement {
  fields: string[];
  expression: string;
  message: string;
  path: string;
  guardMissing: boolean;
}

export function objectRefinements(entity: Entity): ObjectRefinement[] {
  const refinements: ObjectRefinement[] = [];

  for (const field of entity.fields) {
    for (const attr of field.attributes) {
      const name = normalizeName(attr.name);
      const target = attr.params[0];
      if (!target) continue;

      const left = dataProperty(field.name);
      const right = dataProperty(target);

      if (name === "equalsfield") {
        refinements.push({
          fields: [field.name, target],
          expression: `${left} === ${right}`,
          message: attr.params[1] ?? `${field.name} must match ${target}`,
          path: field.name,
          guardMissing: false,
        });
      } else if (name === "comparefield") {
        const operator = attr.params[1];
        if (!operator) continue;
        const jsOperator =
          operator === "=" ? "===" : operator === "<>" ? "!==" : operator;
        refinements.push({
          fields: [field.name, target],
          expression: `${left} ${jsOperator} ${right}`,
          message:
            attr.params[2] ?? `${field.name} must be ${operator} ${target}`,
          path: field.name,
          guardMissing: true,
        });
      } else if (name === "afterfield") {
        refinements.push({
          fields: [field.name, target],
          expression: `${left} > ${right}`,
          message: attr.params[1] ?? `${field.name} must be after ${target}`,
          path: field.name,
          guardMissing: true,
        });
      } else if (name === "beforefield") {
        refinements.push({
          fields: [field.name, target],
          expression: `${left} < ${right}`,
          message: attr.params[1] ?? `${field.name} must be before ${target}`,
          path: field.name,
          guardMissing: true,
        });
      } else if (name === "requiredif") {
        const value = literal(attr.params[1] ?? "", attr.paramKinds?.[1]);
        refinements.push({
          fields: [target, field.name],
          expression: `!(${right} === ${value}) || ${left} != null`,
          message:
            attr.params[2] ??
            `${field.name} is required when ${target} is ${attr.params[1]}`,
          path: field.name,
          guardMissing: false,
        });
      } else if (name === "exactlyoneof") {
        const fields = attr.params.map(dataProperty);
        refinements.push({
          fields: [...new Set(attr.params)],
          expression: `[${fields.join(", ")}].filter((value) => value != null).length === 1`,
          message: `Exactly one of ${attr.params.join(", ")} is required`,
          path: field.name,
          guardMissing: false,
        });
      } else if (name === "atleastoneof") {
        const fields = attr.params.map(dataProperty);
        refinements.push({
          fields: [...new Set(attr.params)],
          expression: `[${fields.join(", ")}].some((value) => value != null)`,
          message: `At least one of ${attr.params.join(", ")} is required`,
          path: field.name,
          guardMissing: false,
        });
      }
    }
  }

  return refinements;
}

export function dataProperty(name: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)
    ? `data.${name}`
    : `data[${JSON.stringify(name)}]`;
}
