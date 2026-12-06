import type { Enum, EnumMember } from "./types";

/**
 * Return the members of an enum, synthesizing them from `values` for older
 * ASTs and introspected enums that do not carry member details.
 */
export function getEnumMembers(enumDef: Enum): EnumMember[] {
  if (enumDef.members && enumDef.members.length > 0) {
    return enumDef.members;
  }

  return enumDef.values.map((name) => ({ name, attributes: [] }));
}

/**
 * The values a database stores for an enum. A member without `@map` uses its
 * logical name.
 */
export function getEnumPhysicalValues(enumDef: Enum): string[] {
  return getEnumMembers(enumDef).map((member) => member.map ?? member.name);
}

export function getEnumMember(
  enumDef: Enum,
  name: string
): EnumMember | undefined {
  return getEnumMembers(enumDef).find((member) => member.name === name);
}
