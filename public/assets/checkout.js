export const validWeight = (value) => Number.isInteger(value) && value >= 50 && value <= 2000;

export function normalizeCheckoutPhone(value) {
  if (typeof value !== 'string' || value.length > 30 || !/^\+?[\d\s()-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, '').replace(/^8/, '7');
  return /^7\d{10}$/.test(digits) ? '+' + digits : null;
}
