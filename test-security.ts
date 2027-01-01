// Security rules, each checked from the outside. Runs on a temporary folder, or on an empty throwaway
// MongoDB with TEST_MONGODB_URI. Nothing is sent to other services.
import { createHash, createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { startRazorpay } from './test-razorpay';

// Stands in for the old first password, which is not written down here: the server only knows its hash
const OLD_FIRST_PASSWORD = 'stand-in-first-password';
const KNOWN_HASH = fs.readFileSync(new URL('./server.ts', import.meta.url), 'utf8').match(/KNOWN_PASSWORD_HASH = '([^']+)'/)![1];
const realCompare = bcrypt.compare;
bcrypt.compare = (async (password: string, hash: string) => hash === KNOWN_HASH ? password === OLD_FIRST_PASSWORD : realCompare(password, hash)) as typeof bcrypt.compare;
const WEBHOOK_SECRET = 'test-webhook-secret';
const PORT = Number(process.env.TEST_PORT || 4108); // the one after it stands in for Razorpay
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cakecampus-security-'));
Object.assign(process.env, {
  ADMIN_DEFAULT_PASSWORD: OLD_FIRST_PASSWORD, JWT_SECRET: 'test-secret', MONGODB_URI: process.env.TEST_MONGODB_URI || '', VERCEL: '',
  PORT: String(PORT), NODE_ENV: 'test', OWNER_EMAIL: 'owner@test.example',
  RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 'x', RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET, RAZORPAY_TEST_API_URL: `http://127.0.0.1:${PORT + 1}`,
  RESEND_API_KEY: '', GOOGLE_SHEETS_WEBHOOK_URL: '', NOTION_TOKEN: '', NOTION_API_KEY: '', WHATSAPP_TOKEN: ''
});
const networkFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init?: any) => {
  if (String(url?.url || url).startsWith('http://127.0.0.1')) return networkFetch(url, init);
  throw new Error('Tests must not use the network');
}) as typeof fetch;

const models = await import('./src/server/models');
const { createCustomerUser, createOrUpdateGoogleUser, updateUserProfile, findAdminByEmail, saveOrder, saveImage, getCakes, countHit,
  connectDatabase, deleteOrdersInDb } = models;
await startRazorpay(PORT + 1);
await import('./server');
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 100 && !await fetch(`${BASE}/api/health`).then(r => r.ok, () => false); i++) await new Promise(r => setTimeout(r, 100));

let failed = 0;
const assert = (ok: boolean, name: string) => {
  console.log(`${ok ? '✅ [PASS]' : '❌ [FAIL]'} ${name}`);
  if (!ok) failed++;
};
const api = async (method: string, url: string, body?: unknown, token?: string) => {
  const r = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { ...(await r.json().catch(() => ({}))), http: r.status } as any; // the answer's own `status` is the order's
};
const sign = (claims: object) => jwt.sign(claims, 'test-secret');
const mark = `${Date.now()}`.slice(-6);
const pickupDate = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
const orderFor = (orderId: string, email: string, extra = {}) => ({
  orderId,
  customer: { name: 'Ravi Kumar', phone: '9876543210', email, rollNumber: '21BQ1A0501' },
  pickupDate: new Date(`${pickupDate}T00:00:00.000Z`), pickupPoint: 'Gate', items: [], itemsTotal: 500, deliveryCharge: 50, totalAmount: 550,
  status: 'PAYMENT_PENDING' as const,
  payment: { method: 'UPI_QR' as const, upiId: 'owner@bank', verificationStatus: 'PENDING' as const },
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...extra
});

// --- Admin sign-in ---
const ADMIN = 'admin@cakecampus.edu';
const adminLogin = (password: string) => api('POST', '/api/admin/login', { email: ADMIN, password });
const first = await adminLogin(OLD_FIRST_PASSWORD);
assert(first.http === 200 && first.mustChangePassword === true, 'Logging in with the old first password asks for a new one');
const admin = (await findAdminByEmail(ADMIN))!;
const oldSession = sign({ adminId: admin.id, email: ADMIN, role: 'superadmin', pw: createHash('sha256').update(admin.passwordHash).digest('hex').slice(0, 16) });
const oldSettings = await api('GET', '/api/admin/settings', undefined, oldSession);
const oldMe = await api('GET', '/api/admin/me', undefined, oldSession);
assert(oldSettings.http === 403 && oldSettings.code === 'MUST_CHANGE_PASSWORD' && oldMe.http === 200 && oldMe.mustChangePassword === true, 'So does a session from before this rule, without being signed out');
const changed = await api('POST', '/api/admin/change-password', { currentPassword: OLD_FIRST_PASSWORD, newPassword: 'a-brand-new-one' }, oldSession);
const boss = changed.token;
assert(changed.http === 200 && (await api('GET', '/api/admin/settings', undefined, boss)).http === 200, 'After the change the admin page opens');
assert((await api('POST', '/api/admin/change-password', { currentPassword: 'a-brand-new-one', newPassword: OLD_FIRST_PASSWORD }, boss)).http === 400, 'The old first password is not accepted as the new one');

const good: number[] = [];
for (let i = 0; i < 12; i++) good.push((await adminLogin('a-brand-new-one')).http);
const bad: number[] = [];
for (let i = 0; i < 11; i++) bad.push((await adminLogin(`wrong-guess-${i}`)).http);
assert(good.every(s => s === 200), 'Correct logins do not use up tries');
assert(bad.slice(0, 10).every(s => s === 401) && bad[10] === 429, 'The 11th wrong admin password is refused');

// --- Customers ---
const target = await createCustomerUser({ name: 'Target', email: `target${mark}@a.com`, password: 'long-enough' });
const targetLogin = () => api('POST', '/api/auth/login', { email: target.email, password: 'long-enough' });
await countHit(`login:customer:${target.email}`, 15 * 60_000, 400);
assert((await targetLogin()).http === 200, 'Hundreds of wrong guesses by strangers do not lock a customer out');
const other = await createCustomerUser({ name: 'Other', email: `other${mark}@a.com`, password: 'long-enough' });
await countHit(`login:customer:${other.email}`, 15 * 60_000, 500);
assert((await api('POST', '/api/auth/login', { email: other.email, password: 'long-enough' })).http === 429, 'The limit for one account from everywhere still exists');

const email = `mine${mark}@a.com`;
const guest = `CC-G${mark}`;
await saveOrder(orderFor(guest, email));
const joined = await api('POST', '/api/auth/register', { name: 'Someone', email, password: 'long-enough', phone: '9000000001', rollNumber: 'FAKE1' });
const seen = async (token: string) => (await api('GET', '/api/customer/orders', undefined, token)).orders.some((o: any) => o.orderId === guest);
assert(joined.http === 201 && !await seen(joined.token), 'An unconfirmed email does not show orders without an account in the list');
assert((await api('GET', `/api/orders/${guest}/payment`, undefined, joined.token)).http === 404, 'Nor does it open their payment page');
const owner = await createOrUpdateGoogleUser({ name: 'Ravi', email, googleId: 'g' });
const ownerToken = sign({ userId: owner.id, email, role: 'customer', sv: owner.sessionVersion });
assert(await seen(ownerToken) && (await api('GET', '/api/auth/me', undefined, joined.token)).http === 401, 'Once Google confirms the email, its owner sees them and the earlier session ends');
assert(!owner.passwordHash && !owner.phone && !owner.rollNumber, 'The earlier password, phone and roll number are removed');
assert(await updateUserProfile(owner.id!, { phone: '9000000001' }, 0) === null && await updateUserProfile(owner.id!, { phone: '9876543210' }, 1) !== null, 'A change that began in an ended session is not saved');

// --- Orders ---
const cake = (await getCakes()).find(c => c.toppings.length && c.addOns.length)!;
const order = (options: object) => api('POST', '/api/orders', {
  customer: { name: 'Ravi Kumar', phone: '9876543210', email, rollNumber: '21BQ1A0501' }, pickupDate,
  items: [{ cakeId: cake.id, weightKey: cake.weights[0].key, flavourKey: cake.flavours[0].key, qty: 1, ...options }]
}, ownerToken);
const topping = cake.toppings[0].key;
assert((await order({ toppingKeys: [topping], addOnKeys: [cake.addOns[0].key] })).http === 201, 'An order with a topping and an add-on works');
assert((await order({ toppingKeys: Array(1000).fill(topping) })).http === 400 && (await order({ addOnKeys: [cake.addOns[0].key, cake.addOns[0].key.toUpperCase()] })).http === 400, 'Repeated toppings and add-ons are refused');
assert((await order({ toppingKeys: 'text' })).http === 400 && (await order({ addOnKeys: { a: 1 } })).http === 400, 'Toppings and add-ons that are not a list are refused');

const track = (query: string) => api('GET', `/api/orders/track?orderId=${guest}${query}`);
assert((await track('')).http === 400 && (await track('&phone=9111111111')).http === 404 && (await track('&phone=9876543210')).http === 200, 'Tracking needs the right phone number or email');

// --- Razorpay webhook ---
const hook = (body: string, signature?: string) => fetch(`${BASE}/api/razorpay/webhook`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(signature && { 'X-Razorpay-Signature': signature }) }, body
}).then(r => r.status);
const event = JSON.stringify({ event: 'something.else' });
const signature = createHmac('sha256', WEBHOOK_SECRET).update(event).digest('hex');
assert(await hook(event, signature) === 200, 'A webhook signed by Razorpay is accepted');
assert(await hook(event) === 400 && await hook(event, 'f'.repeat(64)) === 400 && await hook(event.replace('else', 'fake'), signature) === 400, 'An unsigned, forged or altered webhook is refused');

// --- Photos ---
const png = Buffer.from('89504e470d0a1a0a00000000', 'hex');
const photo = await fetch(BASE + await saveImage(png));
assert(photo.headers.get('content-type') === 'image/png' && photo.headers.get('x-content-type-options') === 'nosniff', 'Photos are served as what they are');
const html = await fetch(BASE + await saveImage(Buffer.from('<script>alert(1)</script>')));
assert(html.headers.get('content-type') === 'application/octet-stream', 'Anything else is never served as a page');
const asSvg = `data:image/png;base64,${Buffer.from('<svg onload="x"/>').toString('base64')}`;
assert((await api('POST', '/api/admin/images', { imageData: asSvg }, boss)).http === 400, 'A file that only claims to be a photo is not stored');

// --- Database trouble. From here on MongoDB itself is replaced by small stand-ins. ---
Object.assign(mongoose, { connect: async () => mongoose });
process.env.MONGODB_URI = 'mongodb://stand-in';
const query = (result: unknown) => ({ lean: async () => result, then: (ok: any, no: any) => Promise.resolve(result).then(ok, no) });
const inserted: string[] = [];
let used = true;
for (const model of [models.SettingsModel, models.OrderModel, models.AdminModel, models.CakeModel, models.CollegeModel] as any[]) {
  Object.assign(model, {
    // A shop that was running before the "set up" marker existed: one admin, no cakes, no marker
    exists: async () => used && model === models.AdminModel ? { _id: '1' } : null,
    countDocuments: async () => used ? 1 : 0,
    create: async () => ({}),
    insertMany: async () => { inserted.push(model.modelName); }
  });
}
await connectDatabase();
assert(!inserted.includes('Cake'), 'A database already in use gets no demo cakes');
used = false;
await connectDatabase();
assert(inserted.includes('Cake'), 'A new database does');

// The order is paid between the check and the delete
let deleteFilter: any;
Object.assign(models.OrderModel, { find: () => query([]), deleteMany: async (filter: any) => { deleteFilter = filter; } });
await deleteOrdersInDb(['CC-1']);
const matches = (o: any) => deleteFilter.$or?.some((rule: any) => Object.entries(rule).every(([field, test]: any) => {
  const value = field === 'status' ? o.status : o.verified ? 'VERIFIED' : 'PENDING';
  return (!test.$in || test.$in.includes(value)) && (!test.$nin || !test.$nin.includes(value)) && test.$ne !== value;
}));
assert(!matches({ status: 'PAID_VERIFIED', verified: true }) && !matches({ status: 'PREPARING' }) && matches({ status: 'PAYMENT_PENDING' }) && matches({ status: 'COMPLETED', verified: true }), 'An order paid at the last moment is not deleted');

const down = () => { throw new Error('database down'); };
Object.assign(models.UserModel, { findById: down, findOne: down });
Object.assign(models.AdminModel, { findById: down, findOne: down });
console.error = () => {}; // the server logs these on purpose
const token = sign({ userId: '0'.repeat(24), sv: 0 });
const answers = [await api('GET', '/api/auth/me', undefined, token), await api('GET', '/api/customer/orders', undefined, token), await api('GET', '/api/admin/me', undefined, sign({ adminId: '0'.repeat(24), pw: 'x' }))];
assert(answers.every(a => a.http === 503 && a.code === 'TEMPORARY'), 'A database error answers 503 and ends nobody\'s session');

console.log(failed ? `\n❌ ${failed} security checks failed.` : '\n🎉 All security checks passed.');
process.exit(failed ? 1 : 0);
