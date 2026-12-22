/** Colour rules: amber is opportunity, violet is the Reel, blue is sleep, red is a deadline. Nothing else may use them. */
export const C = {
  void: '#05060F',
  deep: '#0A0D20',
  ink: '#10142B',
  steel: '#1B2246',
  slate: '#2C3566',
  haze: '#55608F',
  paper: '#F2E9D8',
  amber: '#FFB347',
  amberHot: '#FFE0A6',
  red: '#FF4438',
  violet: '#A45CFF',
  violetHot: '#E3C6FF',
  blue: '#6FB4FF',
  blueHot: '#CFE6FF',
  coral: '#FF8E72',
} as const;

export const FONT = '"Big Shoulders Display Variable", "Arial Narrow", Impact, sans-serif';
export const font = (px: number, weight = 700) => `${weight} ${px}px ${FONT}`;

export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
export function mix(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const c = (s: number) => Math.round(((x >> s) & 255) + (((y >> s) & 255) - ((x >> s) & 255)) * t);
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

export interface Scarf { id: string; name: string; hint: string; color: string; tip: string }
/** Unlocked by playing. None borrow a colour that already means something. */
export const SCARVES: readonly Scarf[] = [
  { id: 'amber', name: 'Lamplight', hint: 'yours from the start', color: '#FFB347', tip: '#FFE0A6' },
  { id: 'paper', name: 'Ticket stub', hint: 'finish one night', color: '#F2E9D8', tip: '#FFFFFF' },
  { id: 'mint', name: 'Signal clear', hint: 'sleep twice in a night', color: '#74E3B4', tip: '#D3FFEA' },
  { id: 'coral', name: 'First light', hint: 'finish without touching the feed', color: '#FF9A7A', tip: '#FFD9C4' },
  { id: 'gold', name: 'Night pass', hint: 'three-day streak', color: '#E9D25A', tip: '#FFF7C2' },
];
