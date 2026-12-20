// The website's colours (src/styles.css), dark and light.
import { useColorScheme } from 'react-native';

const DARK = {
  dark: true, bg: '#111113', surface: '#1b1b1e', raised: '#26262a', line: '#333338', text: '#ededef', muted: '#a9a9b2',
  brand: '#f4f4f5', onBrand: '#111113', accent: '#a98bff', danger: '#ff6b7d', ok: '#5fd39b', glass: 'rgba(30,30,34,0.92)',
  status: { watching: '#338ced', completed: '#e76624', on_hold: '#00a888', dropped: '#d28e05', plan_to_watch: '#e24d8b' },
};
const LIGHT = {
  dark: false, bg: '#f4f4f6', surface: '#ffffff', raised: '#ebebef', line: '#d9d9df', text: '#17171a', muted: '#55555f',
  brand: '#17171a', onBrand: '#ffffff', accent: '#5a32d6', danger: '#b8233a', ok: '#17794a', glass: 'rgba(255,255,255,0.94)',
  status: { watching: '#257de0', completed: '#f47230', on_hold: '#00b894', dropped: '#f2a600', plan_to_watch: '#ee7fac' },
};
export const ONGOING = '#2ee66f';
export const useTheme = () => (useColorScheme() === 'light' ? LIGHT : DARK);

/** Black or white text, whichever reads on `hex` (as the website's tier labels). */
export const readable = (hex) => {
  const n = parseInt(String(hex).slice(1), 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#14141a' : '#ffffff';
};
