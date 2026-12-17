export function parseModuleSwitch(
  value: string | undefined,
  name: string,
): boolean {
  if (value === undefined || value === "true") return true;
  if (value === "false") return false;
  throw new Error(`${name} must be exactly \"true\" or \"false\"`);
}
