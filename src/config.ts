import { DateTime } from 'luxon';

// API base configuration
// Normalizes the API base URL from VITE_API_URL (stripping trailing /api or slashes).
// In development, defaults to 'http://localhost:4000'.
// In production, defaults to '' (relative path) so frontend & backend hosted together
// on Render or behind a reverse proxy work seamlessly without domain hardcoding.

export function normalizeApiBase(rawUrl?: string, isDev = false): string {
  const trimmed = (rawUrl || '').trim();
  if (trimmed) {
    return trimmed.replace(/\/api\/?$/, '').replace(/\/+$/, '');
  }
  return isDev ? 'http://localhost:4000' : '';
}

const envApiUrl = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_API_URL : undefined;
const isDevMode = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.DEV : false;

export const API_BASE = normalizeApiBase(envApiUrl, isDevMode);

export function formatApiError(err: any, fallback = 'Server connection error.'): string {
  const msg = err?.message || (typeof err === 'string' ? err : '');
  if (!msg || msg === 'Failed to fetch' || msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('Load failed')) {
    return 'We couldn’t reach CakeCampus. Check your connection and try again.';
  }
  return msg || fallback;
}

// Orders for a day close at 6 PM IST the day before (the server enforces the same rule)
export function orderDeadline(now: DateTime = DateTime.now()) {
  const ist = now.setZone('Asia/Kolkata');
  const closed = ist.hour >= 18;
  const pickup = ist.plus({ days: closed ? 2 : 1 });
  const closesAt = ist.startOf('day').plus({ days: closed ? 1 : 0 }).set({ hour: 18 });
  const minutes = Math.ceil(closesAt.diff(ist, 'minutes').minutes);
  return {
    pickupDay: closed ? pickup.toFormat('cccc') : 'tomorrow',
    timeLeft: minutes >= 60 ? `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}` : `${minutes}m`,
    earliestPickup: pickup.toFormat('yyyy-MM-dd'),
    text: closed ? `Order by 6 PM tomorrow for pickup on ${pickup.toFormat('cccc')}` : 'Order by 6 PM today for pickup tomorrow'
  };
}

// The one college we serve. Its pickup point comes from the server's record with this code when there is one.
export const COLLEGE = {
  id: 'vvitu',
  name: 'Vasireddy Venkatadri International Technological University',
  code: 'VVITU',
  location: 'Nambur',
  pickupPoint: 'N-block',
  isActive: true
};

// Shown in the footer, contact page and FAQ
export const SUPPORT = {
  email: 'cakecampuss@gmail.com',
  phone: '+91 9010677012',
  pickupHours: '11:00 AM – 6:00 PM'
};
