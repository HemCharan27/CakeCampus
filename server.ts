import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { 
  connectDatabase, 
  getCakes, 
  getCakeById, 
  createCakeInDb,
  updateCakeInDb,
  deleteCakeInDb,
  saveImage,
  getImage,
  saveOrder, 
  findOrderByOrderId, 
  findOrdersForTracking, 
  getOrdersPage,
  deleteOrdersInDb,
  updateOrderStatusInDb,
  findAdminByEmail,
  updateAdminPassword,
  getAdminById,
  findUserByEmail,
  findUserById,
  createOrUpdateGoogleUser,
  createCustomerUser,
  updateUserProfile,
  getOrdersForCustomer,
  getSettingValue,
  setSettingValue,
  findOrderByRequest,
  flagOrder,
  countHit,
  savePickupPoint,
  getColleges,
  createCollegeInDb,
  deleteCollegeInDb
} from './src/server/models.js';
import { paymentClosedReason, pickupDateProblem, validateAndCalculateOrder, OrderError } from './src/server/pricingAndCutoff.js';
import { createNotionOrderRow, updateNotionOrderStatus } from './src/server/notionService.js';
import { appendToGoogleSheet } from './src/server/googleSheetsService.js';
import { sendPaymentConfirmationEmails, sendRejectionEmail } from './src/server/emailService.js';
import { sendOrderConfirmedWhatsApp } from './src/server/whatsappService.js';
import { razorpay, paymentMode, createRazorpayOrder, razorpayCheckout, razorpayIdOf, confirmRazorpayOrder, paymentOnItsWay, keysRefused } from './src/server/razorpay.js';
import Razorpay from 'razorpay';
import { verifyFirebaseIdToken } from './src/server/firebaseAuth.js';
import { COLLEGE } from './src/config.js';
import { OrderDocument, OrderStatus, AdminDocument, CakeDocument, CustomerUserDocument } from './src/server/types.js';
import {
  sanitize, getError, validateEmail, validatePassword, validateNewPassword, validateName, nameFromGoogle, validatePhone,
  validateRollNumber, validateCollege, validateCakeMessage,
  validateDate, validateUrl, validateSafeText,
  validateCollegeCode, validatePrice,
  validateOptionArray, validateWeightArray, validateImageData, imageMime, VResult
} from './src/server/validation.js';

const app = express();
const port = Number(process.env.PORT || process.env.API_PORT || 4000);
// Without a configured secret, use a random one: sessions reset on restart, but tokens can't be forged.
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(64).toString('hex');
if (!process.env.JWT_SECRET) console.warn('⚠️ JWT_SECRET is not set. Users will be signed out whenever the server restarts.');

// Extend Express Request types for admin and customer auth
declare global {
  namespace Express {
    interface Request {
      admin?: AdminDocument;
      mustChangePassword?: boolean;
      customer?: CustomerUserDocument;
      rawBody?: Buffer; // Razorpay signs the exact bytes it sent
    }
  }
}

// Middleware
// The deployed frontend is always allowed, so a missing env var on the host can't take the live site down
const allowedOrigins = ['https://cake-campus.vercel.app', process.env.FRONTEND_URL, process.env.APP_URL]
  .map((url) => url?.trim().replace(/\/$/, ''))
  .filter((url): url is string => Boolean(url));

app.use(cors({
  // No CORS headers for other origins: browsers block them, while same-origin pages keep working
  origin: allowedOrigins,
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '50mb', verify: (req, _res, body) => { (req as express.Request).rawBody = body; } }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(cookieParser());

// On Vercel each instance connects on its first request. There is no lasting disk, so refuse to run
// without a database or a shared JWT_SECRET instead of losing orders or signing people out at random.
if (process.env.VERCEL) {
  app.set('trust proxy', true); // Vercel overwrites X-Forwarded-For, so clients can't spoof it
  let db: Promise<boolean> | null = null;
  app.use('/api', async (_req, res, next) => {
    db ??= connectDatabase().catch(() => false);
    const problem = !process.env.JWT_SECRET ? 'JWT_SECRET is not set' : (await db) ? null : 'the database is not connected';
    if (!problem) return next();
    db = null; // try again on the next request
    console.error(`API unavailable: ${problem}`);
    res.status(503).json({ error: 'CakeCampus has a short problem. Please try again in a minute.', code: 'TEMPORARY', detail: problem });
  });
}

const getPickupPoint = async (): Promise<string> =>
  (await getColleges(true)).find(c => c.code === COLLEGE.code)?.pickupPoint || COLLEGE.pickupPoint;

// Counts are kept in the database, so every server instance shares them (see countHit)
const rateLimit = (name: string, windowMs: number, max: number): express.RequestHandler => async (req, res, next) => {
  // Prefer the account: behind a proxy or campus Wi-Fi many students share one IP.
  const who = req.customer?.id || req.admin?.id || req.ip;
  if (await countHit(`${name}:${who}`, windowMs) <= max) return next();
  res.status(429).json({ error: 'Too many tries. Please wait a little and try again.' });
};

// Wrong passwords: few per account from one address, and a looser limit per account from everywhere.
// An address that has logged in to the account before skips the looser one, so strangers can't lock the owner out.
const LOGIN_WINDOW = 15 * 60_000;
const KNOWN_WINDOW = 30 * 24 * 60 * 60_000;
const loginKeys = (scope: 'admin' | 'customer', email: string, ip = '') => ({
  own: `login:${scope}:${email}:${ip}`, address: `login:${scope}:${ip}`, account: `login:${scope}:${email}`, known: `known:${scope}:${email}:${ip}`
});
const loginBlocked = async (keys: ReturnType<typeof loginKeys>): Promise<boolean> =>
  await countHit(keys.own, LOGIN_WINDOW) > 10 ||
  await countHit(keys.address, LOGIN_WINDOW) > 100 ||
  (await countHit(keys.account, LOGIN_WINDOW) > 500 && await countHit(keys.known, KNOWN_WINDOW, 0) === 0);
// Only wrong passwords count, so a correct one takes its own try back
const loginSucceeded = ({ own, address, account, known }: ReturnType<typeof loginKeys>) => Promise.all([
  ...[own, address, account].map(key => countHit(key, LOGIN_WINDOW, -1)), countHit(known, KNOWN_WINDOW)
]);

// Hash of the old built-in first password. An admin account that still uses it must choose a new one.
const KNOWN_PASSWORD_HASH = '$2b$10$rxYIHkeijTRLjtrMdnpa6uND40MslyL7.EVupHmVFHCy.yleyYU9m';

// Generate unique human-friendly Order ID e.g. "CC-000123"
const generateOrderId = (): string => {
  return `CC-${crypto.randomInt(100000, 1000000)}`;
};

// Ties a session to the password it was opened with, so changing the password signs out every other device
const passwordStamp = (admin: AdminDocument) =>
  crypto.createHash('sha256').update(admin.passwordHash).digest('hex').slice(0, 16);

const startAdminSession = (res: express.Response, admin: AdminDocument, mustChange = false): string => {
  const token = jwt.sign(
    { adminId: admin.id || admin._id, email: admin.email, role: admin.role, pw: passwordStamp(admin), mustChange },
    JWT_SECRET,
    { expiresIn: '7d' }
  );

  // Set secure HTTP-only cookie
  res.cookie('admin_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
  });
  return token;
};

const readToken = (token: string): any => {
  try { return jwt.verify(token, JWT_SECRET); } catch { return null; } // invalid or expired
};

// Authentication Middleware for Admin
const requireAdminAuth = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  let token = req.cookies?.admin_token;
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7);
  }

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Admin authentication token required.' });
  }

  // A database error is not caught here: it must answer 503, never end the session
  const decoded = readToken(token);
  // Customer tokens share the same secret, so only accept tokens issued by admin login.
  if (!decoded?.adminId) {
    return res.status(401).json({ error: 'Your session has ended. Please log in again.' });
  }
  const admin = await getAdminById(decoded.adminId) || await findAdminByEmail(decoded.email);
  if (!admin || decoded.pw !== passwordStamp(admin)) {
    return res.status(401).json({ error: 'Your session has ended. Please log in again.' });
  }
  // A session from before this rule does not say which password opened it, so it has to choose a new one too
  const mustChange = decoded.mustChange !== false;
  if (mustChange && !['/api/admin/me', '/api/admin/change-password'].includes(req.path)) {
    return res.status(403).json({ error: 'Please choose a new password first.', code: 'MUST_CHANGE_PASSWORD' });
  }
  req.admin = admin;
  req.mustChangePassword = mustChange;
  next();
};

// Authentication Middleware for Customer
const requireCustomerAuth = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  let token = req.cookies?.customer_token;
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7);
  }

  if (!token) {
    return res.status(401).json({ error: 'Customer authentication required.' });
  }

  // A database error is not caught here: it must answer 503, never end the session
  const decoded = readToken(token);
  const user = decoded?.userId ? await findUserById(decoded.userId) : null;
  if (!user || (decoded.sv || 0) !== (user.sessionVersion || 0)) {
    return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
  }
  req.customer = user;
  next();
};

const startCustomerSession = (res: express.Response, user: CustomerUserDocument): string => {
  const token = jwt.sign(
    { userId: user.id || user._id, email: user.email, role: 'customer', sv: user.sessionVersion || 0 },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
  res.cookie('customer_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000
  });
  return token;
};

const publicUser = (user: CustomerUserDocument) => ({
  id: user.id || user._id,
  name: user.name,
  email: user.email,
  phone: user.phone || '',
  rollNumber: user.rollNumber || '',
  college: user.college || '',
  avatarUrl: user.avatarUrl || '',
  hasPassword: Boolean(user.passwordHash)
});

// --- ROUTES ---

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'CakeCampus API',
    payments: paymentMode
  });
});

// Config/Public info
app.get('/api/config', async (_req, res) => {
  const deliveryCharge = await getSettingValue('DELIVERY_CHARGE', 50);
  res.json({
    payments: paymentMode, // 'off' pauses ordering, 'test' takes practice payments only
    pickupPoint: await getPickupPoint(),
    cutoffHourIST: 18,
    deliveryCharge,
    whatsapp: Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
    maxLineItems: 3
  });
});

// --- CUSTOMER AUTHENTICATION ROUTES ---

// Google Sign-In (identity comes only from the verified Firebase ID token, never from the request body)
app.post('/api/auth/google', async (req, res) => {
  try {
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
    if (!projectId) {
      console.error('Google sign-in needs FIREBASE_PROJECT_ID (or VITE_FIREBASE_PROJECT_ID) on the backend.');
      return res.status(503).json({ error: 'Google Sign-In is not configured on the server.' });
    }

    let identity;
    try {
      identity = await verifyFirebaseIdToken(String(req.body?.idToken || ''), projectId);
    } catch (err: any) {
      console.warn('Rejected Google sign-in token:', err?.message || err);
      return res.status(401).json({ error: 'Google sign-in could not be verified. Please try again.' });
    }

    const user = await createOrUpdateGoogleUser({
      email: identity.email,
      name: nameFromGoogle(identity.name),
      googleId: identity.sub,
      avatarUrl: identity.picture
    });

    res.json({
      success: true,
      token: startCustomerSession(res, user),
      user: publicUser(user)
    });
  } catch (err: any) {
    console.error('Google auth error:', err);
    res.status(503).json({ error: 'We couldn\'t sign you in just now. Please try again.', code: 'TEMPORARY' });
  }
});

// Customer Register with Email & Password
app.post('/api/auth/register', rateLimit('register', 10 * 60_000, 30), async (req, res) => {
  try {
    const nameV = validateName(req.body.name);
    if (!nameV.valid) return res.status(400).json({ error: getError(nameV) });
    const emailV = validateEmail(req.body.email);
    if (!emailV.valid) return res.status(400).json({ error: getError(emailV) });
    const passV = validateNewPassword(req.body.password);
    if (!passV.valid) return res.status(400).json({ error: getError(passV) });
    const phoneV = validatePhone(req.body.phone, false);
    if (!phoneV.valid) return res.status(400).json({ error: getError(phoneV) });
    const rollV = validateRollNumber(req.body.rollNumber, false);
    if (!rollV.valid) return res.status(400).json({ error: getError(rollV) });
    const collegeV = validateCollege(req.body.college, false);
    if (!collegeV.valid) return res.status(400).json({ error: getError(collegeV) });

    const existing = await findUserByEmail(emailV.value);
    if (existing) {
      return res.status(400).json({ error: 'An account with this email already exists. Please log in.' });
    }

    const user = await createCustomerUser({
      name: nameV.value,
      email: emailV.value,
      password: passV.value,
      phone: phoneV.value,
      rollNumber: rollV.value,
      college: collegeV.value
    });

    res.status(201).json({
      success: true,
      token: startCustomerSession(res, user),
      user: publicUser(user)
    });
  } catch (err: any) {
    if (err?.code === 11000) return res.status(400).json({ error: 'An account with this email already exists. Please log in.' });
    console.error('Register error:', err);
    res.status(503).json({ error: 'We couldn\'t create your account just now. Please try again.', code: 'TEMPORARY' });
  }
});

// Customer Login with Email & Password
app.post('/api/auth/login', async (req, res) => {
  try {
    const emailV = validateEmail(req.body.email);
    if (!emailV.valid) return res.status(400).json({ error: getError(emailV) });
    const passV = validatePassword(req.body.password);
    if (!passV.valid) return res.status(400).json({ error: getError(passV) });

    const keys = loginKeys('customer', emailV.value, req.ip);
    if (await loginBlocked(keys)) {
      return res.status(429).json({ error: 'Too many wrong passwords. Please wait 15 minutes and try again.' });
    }

    const user = await findUserByEmail(emailV.value);
    // Always compare with something, so neither the answer nor its speed shows which emails have accounts
    const isMatch = await bcrypt.compare(passV.value, user?.passwordHash || KNOWN_PASSWORD_HASH);
    if (!isMatch || !user?.passwordHash) {
      return res.status(401).json({ error: 'Wrong email or password. If you joined with Google, please use the Google button.' });
    }
    await loginSucceeded(keys);

    res.json({
      success: true,
      token: startCustomerSession(res, user),
      user: publicUser(user)
    });
  } catch (err: any) {
    console.error('Login error:', err);
    res.status(503).json({ error: 'We couldn\'t log you in just now. Please try again.', code: 'TEMPORARY' });
  }
});

// Customer Get Profile
app.get('/api/auth/me', requireCustomerAuth, (req, res) => {
  const user = req.customer!;
  res.json({
    success: true,
    user: publicUser(user)
  });
});

// Customer Update Selected College
app.patch('/api/auth/select-college', requireCustomerAuth, async (req, res) => {
  try {
    const user = req.customer!;
    const collegeV = validateCollege(req.body.college, true);
    if (!collegeV.valid) {
      return res.status(400).json({ error: getError(collegeV) });
    }

    const updated = await updateUserProfile(user.id || user._id!, { college: collegeV.value });
    if (!updated) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    res.json({
      success: true,
      message: 'College updated successfully.',
      user: publicUser(updated)
    });
  } catch (err: any) {
    console.error('Select college error:', err);
    res.status(503).json({ error: 'Failed to update college.', code: 'TEMPORARY' });
  }
});

// Customer Update Profile / Set Password
app.patch('/api/auth/profile', requireCustomerAuth, async (req, res) => {
  try {
    const user = req.customer!;
    const { name, phone, rollNumber, college, password, currentPassword } = req.body ?? {};
    const updates: Partial<CustomerUserDocument> = {};
    if (name) {
      const v = validateName(name);
      if (!v.valid) return res.status(400).json({ error: getError(v) });
      updates.name = v.value;
    }
    if (phone !== undefined) {
      const v = validatePhone(phone, false);
      if (!v.valid) return res.status(400).json({ error: getError(v) });
      updates.phone = v.value;
    }
    if (rollNumber !== undefined) {
      const v = validateRollNumber(rollNumber, false);
      if (!v.valid) return res.status(400).json({ error: getError(v) });
      updates.rollNumber = v.value;
    }
    if (college !== undefined) {
      const v = validateCollege(college, false);
      if (!v.valid) return res.status(400).json({ error: getError(v) });
      updates.college = v.value;
    }
    if (password) {
      const v = validateNewPassword(password);
      if (!v.valid) return res.status(400).json({ error: getError(v) });
      if (user.passwordHash) {
        if (await countHit(`password:${user.id}`, LOGIN_WINDOW) > 10) {
          return res.status(429).json({ error: 'Too many tries. Please wait 15 minutes and try again.' });
        }
        // 400, not 401: a mistyped password shouldn't sign the customer out
        if (!await bcrypt.compare(sanitize(currentPassword), user.passwordHash)) {
          return res.status(400).json({ error: currentPassword ? 'Your current password is not correct.' : 'Enter your current password.' });
        }
      }
      updates.passwordHash = await bcrypt.hash(v.value, 10);
      updates.sessionVersion = (user.sessionVersion || 0) + 1; // signs out every other device
    }

    const updated = await updateUserProfile(user.id || user._id!, updates, user.sessionVersion || 0);
    if (!updated) { // signed out from another device while we were checking
      return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    }

    res.json({
      success: true,
      ...(password && { token: startCustomerSession(res, updated) }),
      user: publicUser(updated)
    });
  } catch (err: any) {
    console.error('Profile update error:', err);
    res.status(503).json({ error: 'Your details were not saved. Please try again.', code: 'TEMPORARY' });
  }
});

// Customer Logout
app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('customer_token');
  res.json({ success: true, message: 'Logged out successfully.' });
});

// Customer Orders List
app.get('/api/customer/orders', requireCustomerAuth, async (req, res) => {
  try {
    const user = req.customer!;
    const orders = await getOrdersForCustomer(user.emailConfirmed ? user.email : '', user.id || user._id);
    res.json({ success: true, orders });
  } catch (err: any) {
    console.error('Customer orders error:', err);
    res.status(503).json({ error: 'We couldn\'t load your orders. Please try again.', code: 'TEMPORARY' });
  }
});

// --- ADMIN AUTH ROUTES ---

// Admin Login
app.post('/api/admin/login', async (req, res) => {
  try {
    const emailV = validateEmail(req.body.email);
    if (!emailV.valid) return res.status(400).json({ error: getError(emailV) });
    const passV = validatePassword(req.body.password);
    if (!passV.valid) return res.status(400).json({ error: getError(passV) });

    const keys = loginKeys('admin', emailV.value, req.ip);
    if (await loginBlocked(keys)) {
      return res.status(429).json({ error: 'Too many wrong passwords. Please wait 15 minutes and try again.' });
    }

    const admin = await findAdminByEmail(emailV.value);
    if (!await bcrypt.compare(passV.value, admin?.passwordHash || KNOWN_PASSWORD_HASH) || !admin) {
      return res.status(401).json({ error: 'Wrong admin email or password.' });
    }
    await loginSucceeded(keys);

    const mustChangePassword = await bcrypt.compare(passV.value, KNOWN_PASSWORD_HASH);
    const token = startAdminSession(res, admin, mustChangePassword);

    res.json({
      success: true,
      token,
      ...(mustChangePassword && { mustChangePassword }),
      admin: {
        id: admin.id || admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role
      }
    });
  } catch (err: any) {
    console.error('Admin login error:', err);
    res.status(503).json({ error: 'We couldn\'t log you in just now. Please try again.', code: 'TEMPORARY' });
  }
});

// Admin Logout
app.post('/api/admin/logout', (_req, res) => {
  res.clearCookie('admin_token');
  res.json({ success: true, message: 'Logged out successfully.' });
});

// Admin Profile Check
app.post('/api/admin/change-password', requireAdminAuth, rateLimit('admin-password', 60_000, 10), async (req, res) => {
  try {
    const admin = req.admin!;
    const currentV = validatePassword(req.body?.currentPassword, 'Current password');
    if (!currentV.valid) return res.status(400).json({ error: getError(currentV) });
    const newV = validateNewPassword(req.body?.newPassword, 'New password');
    if (!newV.valid) return res.status(400).json({ error: getError(newV) });
    // 400, not 401: a mistyped password shouldn't sign the admin out
    if (!await bcrypt.compare(currentV.value, admin.passwordHash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    if (newV.value === currentV.value) return res.status(400).json({ error: 'Choose a password different from the current one.' });
    if (await bcrypt.compare(newV.value, KNOWN_PASSWORD_HASH)) return res.status(400).json({ error: 'Please choose a different password.' });

    const updated = await updateAdminPassword(String(admin.id || admin._id), newV.value);
    if (!updated) return res.status(404).json({ error: 'Admin account not found.' });
    res.json({ success: true, token: startAdminSession(res, updated) });
  } catch (err: any) {
    console.error('Admin password change error:', err);
    res.status(503).json({ error: 'The password was not changed. Please try again.', code: 'TEMPORARY' });
  }
});

app.get('/api/admin/me', requireAdminAuth, (req, res) => {
  const admin = req.admin!;
  res.json({
    success: true,
    ...(req.mustChangePassword && { mustChangePassword: true }),
    admin: {
      id: admin.id || admin._id,
      name: admin.name,
      email: admin.email,
      role: admin.role
    }
  });
});

// --- COLLEGE / CAMPUS ROUTES ---

// 1. GET /api/colleges - List all active colleges
app.get('/api/colleges', async (_req, res) => {
  try {
    const colleges = await getColleges();
    res.json({ success: true, colleges });
  } catch (err: any) {
    console.error('Error fetching colleges:', err);
    res.status(503).json({ error: 'We couldn\'t load the pickup point. Please try again.', code: 'TEMPORARY' });
  }
});

// Admin Add College
app.post('/api/admin/colleges', requireAdminAuth, async (req, res) => {
  try {
    const nameV = validateSafeText(req.body.name, 'College name', 150, true);
    if (!nameV.valid) return res.status(400).json({ error: getError(nameV) });
    const codeV = validateCollegeCode(req.body.code || req.body.name);
    if (!codeV.valid) return res.status(400).json({ error: getError(codeV) });
    const locV = validateSafeText(req.body.location, 'Location', 100);
    if (!locV.valid) return res.status(400).json({ error: getError(locV) });
    const ppV = validateSafeText(req.body.pickupPoint, 'Pickup point', 150);
    if (!ppV.valid) return res.status(400).json({ error: getError(ppV) });

    const code = codeV.value || nameV.value.toUpperCase();
    if ((await getColleges(true)).some(c => c.code === code)) {
      return res.status(409).json({ error: `A college with code "${code}" already exists.` });
    }

    const created = await createCollegeInDb({
      name: nameV.value,
      code,
      location: locV.value,
      pickupPoint: ppV.value || 'CakeCampus Point',
      isActive: true
    });

    res.status(201).json({ success: true, college: created });
  } catch (err: any) {
    console.error('Admin create college error:', err);
    res.status(503).json({ error: 'Failed to add college.', code: 'TEMPORARY' });
  }
});

// Admin Delete College
app.delete('/api/admin/colleges/:id', requireAdminAuth, async (req, res) => {
  try {
    const success = await deleteCollegeInDb(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'College not found.' });
    }
    res.json({ success: true, message: 'College deleted successfully.' });
  } catch (err: any) {
    console.error('Admin delete college error:', err);
    res.status(503).json({ error: 'Failed to delete college.', code: 'TEMPORARY' });
  }
});

// --- CAKE CATALOG ROUTES ---

// 1. GET /api/cakes - List available cakes
app.get('/api/cakes', async (req, res) => {
  try {
    const cakes = await getCakes(req.query.all === 'true');
    res.json(cakes);
  } catch (err: any) {
    console.error('Error fetching cakes:', err);
    res.status(503).json({ error: 'We couldn\'t load the menu. Please try again.', code: 'TEMPORARY' });
  }
});

// 2. GET /api/cakes/:id - Cake details
app.get('/api/cakes/:id', async (req, res) => {
  try {
    const cake = await getCakeById(req.params.id);
    if (!cake) {
      return res.status(404).json({ error: 'Cake not found.' });
    }
    res.json(cake);
  } catch (err: any) {
    console.error('Error fetching cake:', err);
    res.status(503).json({ error: 'We couldn\'t load this cake. Please try again.', code: 'TEMPORARY' });
  }
});

// Cake photos. A photo's address never changes content, so browsers and the CDN can keep it.
app.get('/api/images/:id', async (req, res) => {
  try {
    const data = await getImage(req.params.id);
    if (!data) return res.status(404).json({ error: 'Photo not found.' });
    res.set({
      'Content-Type': imageMime(data) || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable'
    }).send(data);
  } catch (err: any) {
    console.error('Error fetching photo:', err);
    res.status(503).json({ error: 'Failed to load photo.', code: 'TEMPORARY' });
  }
});

// Admin photo upload: one photo per request, because Vercel rejects requests over about 4.5 MB
app.post('/api/admin/images', requireAdminAuth, async (req, res) => {
  try {
    const imageV = validateImageData(req.body?.imageData);
    if (!imageV.valid) return res.status(400).json({ error: getError(imageV) });
    res.status(201).json({ success: true, url: await saveImage(imageV.value) });
  } catch (err: any) {
    console.error('Photo upload error:', err);
    res.status(503).json({ error: 'Failed to save the photo. Please try again.', code: 'TEMPORARY' });
  }
});

// Accepts uploaded photos and web links; moves any photo still embedded in the cake itself into photo storage
const cleanCakeImages = async (raw: unknown): Promise<VResult<string[]>> => {
  if (!Array.isArray(raw)) return { valid: true, value: [] };
  if (raw.length > 10) return { valid: false, error: 'An item can have at most 10 photos.' };
  const images: string[] = [];
  for (const entry of raw) {
    const uploaded = String(entry).match(/\/api\/images\/[a-f0-9]{24}$/);
    if (uploaded) {
      images.push(uploaded[0]);
    } else if (String(entry).startsWith('data:')) {
      const v = validateImageData(entry);
      if (!v.valid) return { valid: false, error: getError(v) };
      images.push(await saveImage(v.value));
    } else {
      const v = validateUrl(entry, true);
      if (!v.valid) return { valid: false, error: `Photo link: ${getError(v)}` };
      images.push(v.value);
    }
  }
  return { valid: true, value: images };
};

// No default: an item with egg must never be sold as eggless because someone forgot to choose
const readDietary = (body: any): 'eggless' | 'egg' | null =>
  typeof body.isEggless === 'boolean' ? (body.isEggless ? 'eggless' : 'egg')
    : ['eggless', 'egg'].includes(body.dietary) ? body.dietary : null;

// Admin Create Cake
app.post('/api/admin/cakes', requireAdminAuth, async (req, res) => {
  try {
    const nameV = validateSafeText(req.body.name, 'Cake name', 100, true);
    if (!nameV.valid) return res.status(400).json({ error: getError(nameV) });
    const descV = validateSafeText(req.body.description, 'Description', 500);
    if (!descV.valid) return res.status(400).json({ error: getError(descV) });
    const catV = validateSafeText(req.body.category, 'Category', 50);
    if (!catV.valid) return res.status(400).json({ error: getError(catV) });
    const weightsV = validateWeightArray(req.body.weights, true);
    if (!weightsV.valid) return res.status(400).json({ error: getError(weightsV) });
    const flavoursV = validateOptionArray(req.body.flavours, 'Flavours', true);
    if (!flavoursV.valid) return res.status(400).json({ error: getError(flavoursV) });
    const toppingsV = validateOptionArray(req.body.toppings, 'Toppings');
    if (!toppingsV.valid) return res.status(400).json({ error: getError(toppingsV) });
    const addOnsV = validateOptionArray(req.body.addOns, 'Add-ons');
    if (!addOnsV.valid) return res.status(400).json({ error: getError(addOnsV) });
    const itemType = sanitize(req.body.itemType) || 'cake';
    if (!['cake', 'biscuit'].includes(itemType)) return res.status(400).json({ error: 'Item type must be "cake" or "biscuit".' });
    const dietary = readDietary(req.body);
    if (!dietary) return res.status(400).json({ error: 'Choose Veg (eggless) or Non-veg (egg).' });

    const imagesV = await cleanCakeImages(req.body.images);
    if (!imagesV.valid) return res.status(400).json({ error: getError(imagesV) });
    const created = await createCakeInDb({
      name: nameV.value,
      description: descV.value,
      images: imagesV.value.length ? imagesV.value : [`https://images.unsplash.com/photo-${itemType === 'biscuit' ? '1558961363-fa8fdf82db35' : '1578985545062-69928b1d9587'}?auto=format&fit=crop&w=800&q=80`],
      weights: weightsV.value,
      flavours: flavoursV.value,
      toppings: toppingsV.value,
      addOns: addOnsV.value,
      category: catV.value || 'Classic',
      itemType: itemType as 'cake' | 'biscuit',
      dietary,
      isAvailable: req.body.isAvailable !== false
    });
    res.status(201).json({
      success: true,
      cake: created
    });
  } catch (err: any) {
    res.status(503).json({ error: 'Failed to create cake.', code: 'TEMPORARY' });
  }
});

// Admin Update Cake
app.patch('/api/admin/cakes/:id', requireAdminAuth, async (req, res) => {
  try {
    const body = req.body ?? {};
    const updates: Partial<CakeDocument> = {};
    const checks: Record<string, () => VResult<any>> = {
      name: () => validateSafeText(body.name, 'Cake name', 100, true),
      description: () => validateSafeText(body.description, 'Description', 500),
      category: () => validateSafeText(body.category, 'Category', 50),
      weights: () => validateWeightArray(body.weights, true),
      flavours: () => validateOptionArray(body.flavours, 'Flavours', true),
      toppings: () => validateOptionArray(body.toppings, 'Toppings', true),
      addOns: () => validateOptionArray(body.addOns, 'Add-ons', true)
    };
    for (const [key, check] of Object.entries(checks)) {
      if (body[key] === undefined) continue;
      const v = check();
      if (!v.valid) return res.status(400).json({ error: getError(v) });
      (updates as any)[key] = v.value;
    }
    if (body.itemType !== undefined) {
      if (!['cake', 'biscuit'].includes(body.itemType)) return res.status(400).json({ error: 'Item type must be "cake" or "biscuit".' });
      updates.itemType = body.itemType;
    }
    if (body.dietary !== undefined || body.isEggless !== undefined) {
      const dietary = readDietary(body);
      if (!dietary) return res.status(400).json({ error: 'Choose Veg (eggless) or Non-veg (egg).' });
      updates.dietary = dietary;
    }
    if (body.isAvailable !== undefined) updates.isAvailable = body.isAvailable === true;
    const imagesV = await cleanCakeImages(body.images);
    if (!imagesV.valid) return res.status(400).json({ error: getError(imagesV) });
    if (imagesV.value.length) updates.images = imagesV.value;

    const updated = await updateCakeInDb(req.params.id, updates);
    if (!updated) {
      return res.status(404).json({ error: 'Cake not found.' });
    }
    res.json({ success: true, cake: updated });
  } catch (err: any) {
    res.status(503).json({ error: 'Failed to update cake.', code: 'TEMPORARY' });
  }
});

// Admin Delete Cake
app.delete('/api/admin/cakes/:id', requireAdminAuth, async (req, res) => {
  try {
    const success = await deleteCakeInDb(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'Cake not found or could not be deleted.' });
    }
    res.json({ success: true, message: 'Cake deleted successfully.' });
  } catch (err: any) {
    res.status(503).json({ error: 'Failed to delete cake.', code: 'TEMPORARY' });
  }
});

// --- ORDER & PAYMENT ROUTES ---

// Copies a paid order to Google Sheets and Notion, but no practice orders. Never throws.
const mirrorOrder = async (order: OrderDocument, firstTime: boolean) => {
  if (order.payment.test) return;
  await Promise.all([
    firstTime && appendToGoogleSheet(order), // the sheet only ever adds rows, so once per order
    order.notion?.pageId
      ? updateNotionOrderStatus(order.notion.pageId, order.status, { utr: order.payment.utr })
      : createNotionOrderRow(order).then(({ pageId, pageUrl }) => pageId && updateOrderStatusInDb(order.orderId, undefined, undefined, { pageId, pageUrl }))
  ]).catch(err => console.error('Error copying the order to Notion or Google Sheets:', err));
};

// The receipt and WhatsApp messages for a verified payment, each once per order. An email that failed can go out later. Never throws.
const announcePaid = async (order: OrderDocument) => {
  try {
    const [customer, admin, whatsapp] = await Promise.all((['emailSentToCustomer', 'emailSentToAdmin', 'whatsappSent'] as const).map(flag => flagOrder(order.orderId, flag)));
    const [mail] = await Promise.all([sendPaymentConfirmationEmails(order, customer, admin), whatsapp && sendOrderConfirmedWhatsApp(order)]);
    if (customer && !mail.customerSent) await flagOrder(order.orderId, 'emailSentToCustomer', false);
    if (admin && !mail.adminSent) await flagOrder(order.orderId, 'emailSentToAdmin', false);
  } catch (err) {
    console.error('Error sending the order confirmation:', err);
  }
};

// Confirms the order if Razorpay has the money, then tells everyone. Safe to call repeatedly.
// Awaited because Vercel may freeze the function once the response is sent.
const settleRazorpayOrder = async (razorpayOrderId: string) => {
  const order = await confirmRazorpayOrder(razorpayOrderId);
  if (order) await Promise.all([announcePaid(order), mirrorOrder(order, !order.payment.submittedAt)]);
};

/** The order as it is after asking Razorpay. `checking` is true while a payment may still be on its way. */
const refreshPayment = async (order: OrderDocument): Promise<{ order: OrderDocument; checking: boolean }> => {
  const id = razorpayIdOf(order);
  if (!razorpay || !id || order.payment.verificationStatus === 'VERIFIED') return { order, checking: false };
  await settleRazorpayOrder(id);
  const now = await findOrderByOrderId(order.orderId) || order;
  return { order: now, checking: now.payment.verificationStatus !== 'VERIFIED' && await paymentOnItsWay(id) };
};

const ORDERING_PAUSED = { error: 'Online payment is being set up. You can order here soon.', code: 'PAYMENT_NOT_CONFIGURED' };

/** What the payment page shows */
const paymentPage = (order: OrderDocument) => ({
  success: true,
  orderId: order.orderId,
  totalAmount: order.totalAmount,
  status: order.status,
  customer: { name: order.customer.name, phone: order.customer.phone, email: order.customer.email },
  test: paymentMode === 'test'
});

// Only the customer who placed the order. Anyone else gets the same answer as for an order that doesn't exist.
const findOwnOrder = async (req: express.Request): Promise<OrderDocument | null> => {
  const order = await findOrderByOrderId(String(req.params.orderId));
  const me = req.customer!;
  const mine = order?.userId
    ? order.userId === String(me.id || me._id)
    : me.emailConfirmed && order?.customer.email.toLowerCase() === me.email.toLowerCase();
  return mine ? order : null;
};

// Razorpay calls this when an order is paid, even if the customer has closed the page
app.post('/api/razorpay/webhook', async (req, res) => {
  const signature = req.get('X-Razorpay-Signature');
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) console.error('RAZORPAY_WEBHOOK_SECRET is not set, so Razorpay webhooks are refused.');
  if (!secret || !signature || !req.rawBody || !Razorpay.validateWebhookSignature(req.rawBody.toString('utf8'), signature, secret)) {
    return res.status(400).json({ error: 'Invalid signature.' });
  }
  try {
    const { id: razorpayOrderId, receipt } = req.body?.payload?.order?.entity ?? {};
    if (req.body?.event === 'order.paid' && razorpayOrderId) {
      await settleRazorpayOrder(razorpayOrderId);
      // The server may have stopped after saving the payment but before the messages went out
      const order = await findOrderByOrderId(String(receipt));
      if (order?.status === 'PAID_VERIFIED' && order.payment.razorpayOrderId === razorpayOrderId) await announcePaid(order);
    }
    res.json({ received: true });
  } catch (err) {
    console.error('Razorpay webhook error:', err);
    res.status(503).json({ error: 'Please retry.', code: 'TEMPORARY' }); // Razorpay sends it again later
  }
});

// The checkout page asks this after Razorpay closes
app.post('/api/orders/:orderId/check-payment', requireCustomerAuth, rateLimit('check-payment', 60_000, 30), async (req, res) => {
  try {
    const mine = await findOwnOrder(req);
    if (!mine) return res.status(404).json({ error: 'Order not found.' });
    const { order, checking } = await refreshPayment(mine);
    // `status` matters too: the money can arrive for an order that was cancelled meanwhile
    res.json({ paid: order.payment.verificationStatus === 'VERIFIED', status: order.status, late: order.payment.late || undefined, checking });
  } catch (err) {
    console.error('Payment check error:', err);
    res.status(503).json({ error: 'We could not check the payment. Please try again.', code: 'TEMPORARY' });
  }
});

// 3. POST /api/orders - Create Order
app.post('/api/orders', requireCustomerAuth, rateLimit('order', 60_000, 10), async (req, res) => {
  try {
    const { customer, cakeMessage, pickupDate, college, items } = req.body ?? {};
    const userId = String(req.customer!.id || req.customer!._id);

    const answer = (code: number, order: OrderDocument, details?: Awaited<ReturnType<typeof razorpayCheckout>>) => res.status(code).json({
      ...paymentPage(order),
      order,
      razorpay: details, // left out for an order that existed already: GET .../payment first checks whether it was paid
      pickupDate: new Date(order.pickupDate).toISOString().slice(0, 10),
      pickupPoint: order.pickupPoint
    });

    // The same request again (the answer got lost, or a double tap) gets the order it already made
    const clientRequestId = sanitize(req.body?.clientRequestId) || undefined;
    if (clientRequestId && !/^[\w-]{8,64}$/.test(clientRequestId)) return res.status(400).json({ error: 'Please reload the page and try again.' });
    const earlier = clientRequestId && await findOrderByRequest(userId, clientRequestId);
    if (earlier) return answer(200, earlier);

    if (!razorpay) return res.status(503).json(ORDERING_PAUSED);

    // Validate customer details
    const custNameV = validateName(customer?.name, 'Customer name');
    if (!custNameV.valid) return res.status(400).json({ error: getError(custNameV) });
    const custPhoneV = validatePhone(customer?.phone, true);
    if (!custPhoneV.valid) return res.status(400).json({ error: getError(custPhoneV) });
    const custEmailV = validateEmail(customer?.email);
    if (!custEmailV.valid) return res.status(400).json({ error: getError(custEmailV) });
    const custRollV = validateRollNumber(customer?.rollNumber, true);
    if (!custRollV.valid) return res.status(400).json({ error: getError(custRollV) });

    // Validate pickup date
    const dateV = validateDate(pickupDate, 'Delivery/Pickup Date');
    if (!dateV.valid) return res.status(400).json({ error: getError(dateV) });

    // Business Rule: Validate Pre-Order Cutoff (Previous Day 6:00 PM IST)
    const dateProblem = pickupDateProblem(dateV.value);
    if (dateProblem) return res.status(400).json({ error: dateProblem });

    // Validate cake message
    const msgV = validateCakeMessage(cakeMessage);
    if (!msgV.valid) return res.status(400).json({ error: getError(msgV) });

    // Validate college
    const collegeV = validateCollege(college || customer?.college, false);
    if (!collegeV.valid) return res.status(400).json({ error: getError(collegeV) });

    // Business Rule: Recalculate and validate pricing & items server-side
    const calculatedOrder = await validateAndCalculateOrder(items);

    // What the customer saw on the Pay button is what they pay
    const seen = req.body?.expectedTotal;
    if (seen !== undefined && Number(seen) !== calculatedOrder.totalAmount) {
      return res.status(409).json({ error: `A price has changed. Your total is now ₹${calculatedOrder.totalAmount}. Check your order before you pay.`, code: 'PRICE_CHANGED' });
    }

    const now = new Date().toISOString();
    const pickupPoint = await getPickupPoint();
    const buildOrder = (orderId: string, razorpayOrderId: string): OrderDocument => ({
      orderId,
      userId,
      clientRequestId,
      customer: {
        name: custNameV.value,
        phone: custPhoneV.value,
        email: custEmailV.value,
        rollNumber: custRollV.value,
        college: collegeV.value
      },
      college: collegeV.value,
      cakeMessage: msgV.value,
      pickupDate: new Date(`${dateV.value}T00:00:00.000Z`),
      pickupPoint,
      items: calculatedOrder.items,
      itemsTotal: calculatedOrder.itemsTotal,
      deliveryCharge: calculatedOrder.deliveryCharge,
      totalAmount: calculatedOrder.totalAmount,
      status: 'PAYMENT_PENDING',
      payment: {
        method: 'RAZORPAY',
        razorpayOrderId,
        test: paymentMode === 'test' || undefined,
        verificationStatus: 'PENDING'
      },
      createdAt: now,
      updatedAt: now
    });

    for (let tries = 1; ; tries++) {
      // Razorpay first: if it doesn't answer, nothing has been saved here. An unused Razorpay order does no harm.
      const orderId = generateOrderId();
      const razorpayOrderId = await createRazorpayOrder(orderId, calculatedOrder.totalAmount);
      try {
        const order = await saveOrder(buildOrder(orderId, razorpayOrderId));
        return answer(201, order, await razorpayCheckout(order));
      } catch (err: any) {
        if (err?.code !== 11000 || tries === 5) throw err;
        // Either the same request got here first, or the order ID is taken: then try another one
        const twin = clientRequestId && await findOrderByRequest(userId, clientRequestId);
        if (twin) return answer(200, twin);
      }
    }
  } catch (err: any) {
    if (err instanceof OrderError) return res.status(400).json({ error: err.message, code: err.code });
    console.error('Create order error:', err);
    res.status(503).json({ error: 'We couldn\'t start the payment, so nothing was ordered or paid. Please try again.', code: 'TEMPORARY' });
  }
});

// 4. GET /api/orders/:orderId/payment - What the payment page needs for an order that was placed but not paid
app.get('/api/orders/:orderId/payment', requireCustomerAuth, rateLimit('payment', 60_000, 60), async (req, res) => {
  try {
    const mine = await findOwnOrder(req);
    if (!mine) return res.status(404).json({ error: 'Order not found.' });
    // They may have paid already without us hearing about it
    const { order, checking } = await refreshPayment(mine);
    if (checking) return res.json({ ...paymentPage(order), checking });
    const closed = paymentClosedReason(order);
    if (closed) return res.status(400).json({ error: closed, status: order.status, late: order.payment.late || undefined });
    if (!razorpay) return res.status(503).json(ORDERING_PAUSED);
    // Practice keys must never mark a real order as paid
    if (paymentMode === 'test' && !order.payment.test) {
      return res.status(400).json({ error: 'You can’t pay for this order online yet. If you already paid, don’t pay again. Contact us and we’ll sort it out.', status: order.status });
    }

    res.json({
      ...paymentPage(order),
      mayHavePaid: Boolean(order.payment.upiId), // an order from before Razorpay, when customers paid a UPI ID directly
      razorpay: await razorpayCheckout(order)
    });
  } catch (err: any) {
    console.error('Payment details error:', err);
    res.status(503).json({ error: 'We couldn\'t load the payment page. Please try again.', code: 'TEMPORARY' });
  }
});

// Can be removed once nobody has a page from before Razorpay open any more: that page sent its proof here
app.post('/api/orders/:orderId/payment-proof', (_req, res) => {
  res.status(410).json({ error: 'UPI proof is no longer accepted here. If you already paid, contact us with your order ID.' });
});

const STATUS_TEXT: Record<OrderStatus, string> = {
  PAYMENT_PENDING: 'Waiting for payment',
  PAYMENT_SUBMITTED: 'Payment to check',
  PAID_VERIFIED: 'Paid',
  PAYMENT_REJECTED: 'Payment rejected',
  PREPARING: 'Preparing',
  READY_FOR_PICKUP: 'Ready for pickup',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled'
};

// Another action got there first: say what the order is now, and let the page show it
const answerConflict = async (res: express.Response, orderId: string, problem?: string) => {
  const order = await findOrderByOrderId(orderId);
  if (!order) return res.status(404).json({ error: `Order ${orderId} was not found.` });
  return res.status(409).json({
    error: problem || `Nothing was changed. This order is now "${STATUS_TEXT[order.status]}".`,
    status: order.status,
    order
  });
};

// 6. PATCH /api/admin/orders/:orderId/verify-payment - Admin verify or reject payment
app.patch('/api/admin/orders/:orderId/verify-payment', requireAdminAuth, async (req, res) => {
  try {
    const orderId = String(req.params.orderId);
    const { decision, rejectionReason } = req.body ?? {};

    if (!decision || !['VERIFY', 'REJECT'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be "VERIFY" or "REJECT".' });
    }

    const reasonV = validateSafeText(rejectionReason, 'Rejection reason', 500);
    const updated = decision === 'VERIFY'
      ? await updateOrderStatusInDb(orderId, 'PAID_VERIFIED', {
          verifiedAt: new Date().toISOString(),
          verifiedByAdminId: req.admin?.id || req.admin?._id,
          rejectionReason: '',
          verificationStatus: 'VERIFIED'
        }, undefined, ['PAYMENT_SUBMITTED'])
      : await updateOrderStatusInDb(orderId, 'PAYMENT_REJECTED', {
          rejectionReason: (reasonV.valid ? reasonV.value : '') || 'Payment could not be verified.',
          verificationStatus: 'REJECTED'
        }, undefined, ['PAYMENT_SUBMITTED']);
    if (!updated) return await answerConflict(res, orderId);

    await Promise.all([
      updated.notion?.pageId && updateNotionOrderStatus(updated.notion.pageId, updated.status),
      decision === 'VERIFY' ? announcePaid(updated) : sendRejectionEmail(updated)
    ]);
    res.json({ success: true, message: decision === 'VERIFY' ? 'Payment verified.' : 'Payment rejected.', order: updated });
  } catch (err: any) {
    console.error('Payment verification error:', err);
    res.status(503).json({ error: 'The payment was not saved. Please refresh the order and try again.', code: 'TEMPORARY' });
  }
});

// Admin settings endpoints
app.get('/api/admin/settings', requireAdminAuth, async (_req, res) => {
  const deliveryCharge = await getSettingValue('DELIVERY_CHARGE', 50);
  res.json({
    success: true,
    pickupPoint: await getPickupPoint(),
    settings: [{ key: 'DELIVERY_CHARGE', value: deliveryCharge, currency: 'INR' }],
    payments: { mode: paymentMode, webhook: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET), keysRefused: await keysRefused() }
  });
});

app.patch('/api/admin/settings/pickup-point', requireAdminAuth, async (req, res) => {
  const v = validateSafeText(req.body?.pickupPoint, 'Pickup point', 150, true);
  if (!v.valid) return res.status(400).json({ error: getError(v) });
  const { id: _id, ...college } = COLLEGE;
  await savePickupPoint({ ...college, pickupPoint: v.value });
  res.json({ success: true, pickupPoint: v.value });
});

app.patch('/api/admin/settings/delivery-charge', requireAdminAuth, async (req, res) => {
  const priceV = validatePrice(req.body?.value, 'Campus handling charge');
  if (!priceV.valid) return res.status(400).json({ error: getError(priceV) });
  await setSettingValue('DELIVERY_CHARGE', priceV.value, 'INR');
  res.json({ success: true, message: `Campus handling charge updated to ₹${priceV.value}.` });
});

// Admin manual trigger to send customer confirmation email
app.post('/api/admin/orders/:orderId/send-confirmation-email', requireAdminAuth, async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await findOrderByOrderId(String(orderId));
    if (!order) {
      return res.status(404).json({ error: `Order ${orderId} was not found.` });
    }
    if (order.payment.verificationStatus !== 'VERIFIED') {
      return await answerConflict(res, order.orderId, 'This email says the payment was received, so verify the payment first.');
    }

    const { customerSent, adminSent } = await sendPaymentConfirmationEmails(order);
    if (!customerSent) {
      return res.status(502).json({ error: `Email to ${order.customer.email} could not be sent. Check the email service settings.` });
    }
    await flagOrder(order.orderId, 'emailSentToCustomer');
    res.json({
      success: true,
      message: `Confirmation email sent successfully to ${order.customer.email}`,
      customerSent,
      adminSent
    });
  } catch (err: any) {
    console.error('Send confirmation email error:', err);
    res.status(503).json({ error: 'The email could not be sent. Please try again.', code: 'TEMPORARY' });
  }
});

// 6. GET /api/orders/track - Order tracking (Order ID + Phone/Email)
app.get('/api/orders/track', rateLimit('track', 60_000, 20), async (req, res) => {
  try {
    const orderIdRaw = sanitize(req.query.orderId);
    const phoneOrEmailRaw = sanitize(req.query.phone || req.query.email);

    if (!orderIdRaw) {
      return res.status(400).json({ error: 'Order ID is required.' });
    }
    if (orderIdRaw.length > 20) {
      return res.status(400).json({ error: 'Order ID is too long.' });
    }
    if (!phoneOrEmailRaw || phoneOrEmailRaw.length > 254) {
      return res.status(400).json({ error: 'Phone or Email is required.' });
    }

    const order = await findOrdersForTracking(orderIdRaw, phoneOrEmailRaw);
    if (!order) {
      return res.status(404).json({ 
        error: 'No matching order found. Please check your Order ID and phone number / email.' 
      });
    }

    res.json({
      success: true,
      order: {
        orderId: order.orderId,
        customerName: order.customer.name,
        rollNumber: order.customer.rollNumber,
        pickupDate: order.pickupDate,
        pickupPoint: order.pickupPoint,
        cakeMessage: order.cakeMessage,
        status: order.status,
        items: order.items,
        itemsTotal: order.itemsTotal,
        deliveryCharge: order.deliveryCharge,
        totalAmount: order.totalAmount,
        payment: { method: order.payment.method, verificationStatus: order.payment.verificationStatus, rejectionReason: order.payment.rejectionReason },
        createdAt: order.createdAt,
        updatedAt: order.updatedAt
      }
    });
  } catch (err: any) {
    console.error('Order tracking error:', err);
    res.status(503).json({ error: 'We couldn\'t load this order. Please try again.', code: 'TEMPORARY' });
  }
});

// 7. GET /api/admin/orders - Admin list all orders (Protected by JWT Auth)
app.get('/api/admin/orders', requireAdminAuth, async (req, res) => {
  try {
    const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
    const status = text(req.query.status);
    const pickupDate = text(req.query.pickupDate);
    const before = text(req.query.before) ? new Date(text(req.query.before)) : undefined;
    if ((before && isNaN(before.getTime())) || (pickupDate && !validateDate(pickupDate).valid)) {
      return res.status(400).json({ error: 'That is not a valid date.' });
    }
    res.json(await getOrdersPage({
      status: status === 'ALL' ? '' : status,
      pickupDate,
      search: text(req.query.search).slice(0, 100),
      before,
      limit: Math.min(200, Math.max(1, Math.floor(Number(req.query.limit)) || 100))
    }));
  } catch (err: any) {
    console.error('Admin fetch orders error:', err);
    res.status(503).json({ error: 'The orders couldn\'t be loaded. Please try again.', code: 'TEMPORARY' });
  }
});

// DELETE /api/admin/orders - Delete selected orders
app.delete('/api/admin/orders', requireAdminAuth, async (req, res) => {
  try {
    const { orderIds } = req.body ?? {};
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ error: 'orderIds array is required' });
    }
    const refused = await deleteOrdersInDb(orderIds.map(String));
    if (refused.length) {
      return res.status(409).json({
        error: `Nothing was deleted. ${refused.join(', ')} ${refused.length > 1 ? 'are paid and not finished' : 'is paid and not finished'}. Mark ${refused.length > 1 ? 'them' : 'it'} Completed or Cancelled first.`,
        orderIds: refused
      });
    }
    res.json({ success: true, message: 'Orders deleted successfully' });
  } catch (err: any) {
    console.error('Admin delete orders error:', err);
    res.status(503).json({ error: 'Failed to delete orders.', code: 'TEMPORARY' });
  }
});

// 8. PATCH /api/admin/orders/:orderId/status - Update order status (Protected by JWT Auth)
app.patch('/api/admin/orders/:orderId/status', requireAdminAuth, async (req, res) => {
  try {
    const orderId = String(req.params.orderId);
    const { status, from } = req.body ?? {}; // from: the status the admin page was showing, if it says

    if (!Object.hasOwn(STATUS_TEXT, String(status))) {
      return res.status(400).json({ error: 'That is not a valid order status.' });
    }

    const order = await findOrderByOrderId(orderId);
    if (!order) {
      return res.status(404).json({ error: `Order ${orderId} was not found.` });
    }
    if (status === order.status || (from && from !== order.status)) return await answerConflict(res, orderId);
    if (['PAID_VERIFIED', 'PREPARING', 'READY_FOR_PICKUP', 'COMPLETED'].includes(status) && order.payment.verificationStatus !== 'VERIFIED') {
      return await answerConflict(res, orderId, 'The payment for this order is not verified yet. Choose "Payment to check", then tap Verify.');
    }

    // Keep the payment record in step with the payment statuses. Only Verify (or Razorpay) can mark it as verified.
    const verificationStatus = ({ PAYMENT_PENDING: 'PENDING', PAYMENT_SUBMITTED: 'SUBMITTED', PAYMENT_REJECTED: 'REJECTED' } as const)[status as string];
    const reason = status === 'PAYMENT_REJECTED' ? order.payment.rejectionReason || 'Payment could not be verified.' : undefined;
    const updated = await updateOrderStatusInDb(orderId, status, { verificationStatus, rejectionReason: reason }, undefined, [order.status]);
    if (!updated) return await answerConflict(res, orderId);

    await Promise.all([
      updated.notion?.pageId && updateNotionOrderStatus(updated.notion.pageId, status),
      status === 'PAYMENT_REJECTED' && sendRejectionEmail(updated)
    ]);

    res.json({
      success: true,
      message: `Order status updated to ${STATUS_TEXT[updated.status]}`,
      order: updated
    });
  } catch (err: any) {
    console.error('Admin update status error:', err);
    res.status(503).json({ error: 'Failed to update order status.', code: 'TEMPORARY' });
  }
});

// Serve frontend production build from dist/ directory if present
const distDir = path.resolve('./dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Anything a route didn't handle, such as a database that doesn't answer. Never a reason to sign anyone out.
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(err);
  const status = Number(err?.status);
  if (status >= 400 && status < 500) {
    return res.status(status).json({ error: status === 413 ? 'That is too large to send.' : 'Something in this request was not right. Please try again.' });
  }
  console.error(`${req.method} ${req.path} failed:`, err);
  res.status(503).json({ error: 'CakeCampus has a short problem. Please try again in a minute.', code: 'TEMPORARY' });
});

// Initialize database & Start server (Vercel imports the app instead, see api/index.ts)
if (!process.env.VERCEL) {
  connectDatabase().then(() => {
    app.listen(port, "0.0.0.0", () => {
      console.log(`🎂 CakeCampus backend server running on http://localhost:${port}`);
    });
  }).catch(err => {
    console.error('Database connection failed, starting server in local mode:', err);
    app.listen(port, "0.0.0.0", () => {
      console.log(`🎂 CakeCampus backend server running on http://localhost:${port} (Local Mode)`);
    });
  });
}

export default app;
