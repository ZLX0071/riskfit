// Inputs are unsigned decimal strings already validated by the import parser.
// Keep base-ten precision until the final conversion to the report's number type.
export function decimalSum(values: string[]) {
  const parts = values.map(v => v.split("."));
  const scale = Math.max(...parts.map(([,fraction]) => fraction?.length ?? 0));
  const units = parts.reduce((sum,[whole,fraction = ""]) =>
    sum + BigInt(whole + fraction.padEnd(scale,"0")), BigInt(0));
  return Number(units.toString() + "e-" + scale);
}
