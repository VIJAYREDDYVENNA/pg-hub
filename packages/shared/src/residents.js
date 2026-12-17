/**
 * True when the guardian is recorded as the same person as the emergency contact, which at a PG desk
 * they usually are. Two blank contacts are not "the same person".
 */
export const isGuardianSame = (v) => !!(v.emergencyContactName || v.emergencyContactPhone)
  && (v.guardianName || '') === (v.emergencyContactName || '')
  && (v.guardianPhone || '') === (v.emergencyContactPhone || '');
