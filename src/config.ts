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

const TROUBLE = 'Something went wrong on our side. Please wait a minute and try again.';

/** Errors the browser raises itself (no connection, too slow, an answer that isn't ours) are technical text: never show it */
export function formatApiError(err: any, fallback = TROUBLE): string {
  const msg = err?.message || (typeof err === 'string' ? err : '');
  if (['TypeError', 'TimeoutError', 'AbortError', 'SyntaxError'].includes(err?.name) || /failed to fetch|networkerror|load failed/i.test(msg)) {
    return 'We couldn’t reach CakeCampus. Check your connection and try again.';
  }
  return msg || fallback;
}

/** An error whose message can be shown to a customer. status is 0 when no answer came. */
export type ApiError = Error & { status: number; code?: string; data?: any };

/** Calls our API with a time limit. Anything but a success throws an ApiError. */
export async function api(path: string, { token, body, method = body ? 'POST' : 'GET', timeout = 20_000 }: { token?: string | null; body?: unknown; method?: string; timeout?: number } = {}): Promise<any> {
  const fail = (message: string, status: number): ApiError => Object.assign(new Error(message), { status, code: data?.code, data });
  let res: Response | undefined;
  let data: any;
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeout)
    });
    data = await res.json();
  } catch (err) {
    throw res && !res.ok ? fail(TROUBLE, res.status) : fail(formatApiError(err), 0);
  }
  if (!res.ok) throw fail(data?.error || TROUBLE, res.status);
  return data;
}

export const formatPrice = (amount: number) => `₹${Math.round(amount).toLocaleString('en-IN')}`;

// The fixed amount added to every order. Rename it here and it changes on every page.
export const CHARGE_LABEL = 'Campus handling charge';

// Most of one item in an order, and how far ahead a pickup can be booked (the server enforces both)
export const MAX_QTY = 20;
const MAX_DAYS_AHEAD = 30;

/** The 10 digits of an Indian mobile number typed in any usual way, or null if it isn't one */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/[\s()+-]/g, '').replace(/^91(?=\d{10}$)|^0(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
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
    latestPickup: ist.plus({ days: MAX_DAYS_AHEAD }).toFormat('yyyy-MM-dd'),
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
