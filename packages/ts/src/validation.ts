import type { Attribute, Field } from "@yeti/parse";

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
      const pattern = "^\\+?[1-9]\\d{1,14}$";
      return call(
        "regex",
        [`new RegExp(${JSON.stringify(pattern)})`],
        params[0]
      );
    }
    case "regex": {
      const pattern = params[0];
      if (pattern === undefined) return "";
      return call(
        "regex",
        [`new RegExp(${JSON.stringify(pattern)})`],
        params[1]
      );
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
