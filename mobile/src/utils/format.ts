export const timeAgo = (date?: string | Date | null): string => {
  if (!date) return '';
  const diff = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (diff < 45) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
  if (diff < 86400 * 7) {
    const d = Math.floor(diff / 86400);
    return d === 1 ? 'yesterday' : `${d} days ago`;
  }
  return new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** "in 3 days", "today", "2 days overdue" */
export const relativeDay = (date: string | Date): string => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const days = Math.round((d.getTime() - start.getTime()) / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days overdue`;
};

export const formatDate = (date?: string | Date | null, opts?: Intl.DateTimeFormatOptions) =>
  date ? new Date(date).toLocaleDateString('en-IN', opts || { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export const formatINR = (value: number | string | undefined | null): string => {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/[^\d.]/g, ''));
  if (!Number.isFinite(n) || n === 0) return '₹—';
  return '₹' + Math.round(n).toLocaleString('en-IN');
};

export const initials = (name = 'Farmer') =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase() || 'F';

const AVATAR_COLORS = ['#16A34A', '#2563EB', '#D97706', '#7C3AED', '#DB2777', '#0D9488', '#DC2626', '#4F46E5'];

/** Stable colour per name/id so the same person always gets the same avatar colour */
export const colorFor = (key = '') => {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};

export const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return { text: 'Good morning', icon: '🌤️' };
  if (hour < 17) return { text: 'Good afternoon', icon: '☀️' };
  return { text: 'Good evening', icon: '🌙' };
};

/** WMO weather code → label + icon */
export const weatherInfo = (code?: number) => {
  if (code === undefined || code === null) return { text: '—', icon: '🌡️' };
  if (code === 0) return { text: 'Clear sky', icon: '☀️' };
  if (code === 1) return { text: 'Mainly clear', icon: '🌤️' };
  if (code === 2) return { text: 'Partly cloudy', icon: '⛅' };
  if (code === 3) return { text: 'Overcast', icon: '☁️' };
  if (code <= 48) return { text: 'Fog', icon: '🌫️' };
  if (code <= 57) return { text: 'Drizzle', icon: '🌦️' };
  if (code <= 67) return { text: 'Rain', icon: '🌧️' };
  if (code <= 77) return { text: 'Snow', icon: '🌨️' };
  if (code <= 82) return { text: 'Rain showers', icon: '🌧️' };
  if (code <= 86) return { text: 'Snow showers', icon: '🌨️' };
  return { text: 'Thunderstorm', icon: '⛈️' };
};
