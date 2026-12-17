/** Option lists both apps offer. */
export const GENDERS = [
  { value: '', label: 'Not specified' },
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'OTHER', label: 'Other' },
];

export const ID_TYPES = [
  { value: '', label: 'Not provided' },
  { value: 'AADHAAR', label: 'Aadhaar card' },
  { value: 'PAN', label: 'PAN card' },
  { value: 'PASSPORT', label: 'Passport' },
  { value: 'DRIVING_LICENCE', label: 'Driving licence' },
  { value: 'VOTER_ID', label: 'Voter ID' },
  { value: 'COLLEGE_ID', label: 'College / employee ID' },
  { value: 'OTHER', label: 'Other' },
];

export const BILLING_CYCLES = [
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'HALF_YEARLY', label: 'Half-yearly' },
  { value: 'YEARLY', label: 'Yearly' },
  { value: 'CUSTOM', label: 'Every few months' },
];

export const COMPLAINT_CATEGORIES = ['Electrical', 'Plumbing', 'Furniture', 'Cleaning', 'Internet', 'Appliance', 'Other'];

/**
 * What residents of a PG actually do, in the order a desk is likely to need them. The occupation is
 * stored as this plain text, not a code: it is a description shown back to people, and the list only
 * saves typing.
 */
export const OCCUPATIONS = [
  'Student',
  'Software engineer',
  'IT professional',
  'Private employee',
  'Government employee',
  'Business / self-employed',
  'Doctor / healthcare',
  'Teacher / lecturer',
  'Intern / trainee',
  'Job seeker',
];
