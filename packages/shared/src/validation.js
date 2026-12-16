/** Field rules used by both apps, in the shape react-hook-form expects. The server validates again. */
export const MOBILE_PATTERN = /^[+]?[0-9 ]{10,15}$/;
export const PHONE = { value: MOBILE_PATTERN, message: 'Enter a valid 10-digit mobile number' };
export const OPT_PHONE = { value: /^$|^[+]?[0-9 ]{10,15}$/, message: 'Enter a valid phone number' };
export const EMAIL = { value: /^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address' };
export const MONEY_PATTERN = { value: /^\d+(\.\d{1,2})?$/, message: 'Enter an amount like 5000 or 5000.50' };
export const MONEY_RULE = { pattern: MONEY_PATTERN };
export const PIN_CODE = { value: /^[0-9]{6}$/, message: 'PIN code must be 6 digits' };
export const PASSWORD_RULE = {
  required: 'Enter a new password',
  pattern: { value: /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/, message: 'At least 8 characters with a letter and a number' },
};

/** The message for a value that breaks a rule, or null. For forms that do not use react-hook-form. */
export function check(value, { required, pattern } = {}) {
  const text = value === null || value === undefined ? '' : String(value).trim();
  if (!text) return required || null;
  return pattern && !pattern.value.test(text) ? pattern.message : null;
}
