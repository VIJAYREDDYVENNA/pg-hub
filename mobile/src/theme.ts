/** The web app's colours (frontend/src/styles/theme.css). */
export const colors = {
  primary: '#FF5A0A',
  primaryDeep: '#E84900',
  primaryLight: '#FFF0E5',
  bg: '#FFF9F4',
  card: '#FFFFFF',
  text: '#172033',
  muted: '#687386',
  border: '#F3E6DA',
  success: '#16A34A',
  danger: '#DC2626',
  whatsapp: '#25D366',
};

export const radius = { md: 12, lg: 16 };

export const tone = {
  success: { fg: '#15803D', bg: '#DCFCE7' },
  warning: { fg: '#92600A', bg: '#FEF3C7' },
  danger: { fg: '#B91C1C', bg: '#FEE2E2' },
  info: { fg: '#1D4ED8', bg: '#DBEAFE' },
  secondary: { fg: '#475569', bg: '#EEF2F7' },
};
export type Tone = keyof typeof tone;
