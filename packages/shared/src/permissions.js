/** Permission names the server enforces, and the one rule for whether a user holds one. */
export const PERMISSIONS = {
  HOSTEL_VIEW: 'HOSTEL_VIEW',
  RESIDENT_VIEW: 'RESIDENT_VIEW',
  RESIDENT_MANAGE: 'RESIDENT_MANAGE',
  PAYMENT_VIEW: 'PAYMENT_VIEW',
  PAYMENT_COLLECT: 'PAYMENT_COLLECT',
  ENQUIRY_MANAGE: 'ENQUIRY_MANAGE',
  MAINTENANCE_MANAGE: 'MAINTENANCE_MANAGE',
  NOTIFICATION_SEND: 'NOTIFICATION_SEND',
};

/** Owners may do everything. Residents hold no permissions at all, so this is false for them. */
export function can(user, permission) {
  return !!user && (!!user.roles?.includes('OWNER') || !!user.permissions?.includes(permission));
}
