export function canonicalPlate(raw: string) {
  return raw.toUpperCase().replace(/[ -]/g, '');
}
export function validPlate(raw: string) {
  const plate = canonicalPlate(raw);
  return (
    raw.length <= 30 &&
    (/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(plate) ||
      /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(plate))
  );
}
