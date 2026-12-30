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
  getAllOrders, 
  deleteOrdersInDb,
  updateOrderStatusInDb,
  findAdminByEmail,
  updateAdminPassword,
  getAdminById,
  findUserByEmail,
  findUserById,
  createOrUpdateGoogleUser,
  createCustomerUser,
  updateUserPassword,
  updateUserProfile,
  getOrdersForCustomer,
  getSettingValue,
  setSettingValue,
  findOrderByUtr,
  getColleges,
  createCollegeInDb,
  deleteCollegeInDb
} from './src/server/models.js';
import { paymentClosedReason, checkPickupCutoff, validateAndCalculateOrder } from './src/server/pricingAndCutoff.js';
import { createNotionOrderRow, updateNotionOrderStatus } from './src/server/notionService.js';
import { appendToGoogleSheet } from './src/server/googleSheetsService.js';
import { sendPaymentConfirmationEmails } from './src/server/emailService.js';
import { sendOrderConfirmedWhatsApp } from './src/server/whatsappService.js';
import { razorpay, razorpayCheckout, confirmRazorpayOrder } from './src/server/razorpay.js';
import Razorpay from 'razorpay';
import { verifyFirebaseIdToken } from './src/server/firebaseAuth.js';
import { OrderDocument, OrderStatus, AdminDocument, CakeDocument, CustomerUserDocument } from './src/server/types.js';
import {
  sanitize, getError, validateEmail, validatePassword, validateName, validatePhone,
  validateRollNumber, validateCollege, validateCakeMessage, validateUtr,
  validateOrderId, validateDate, validateUrl, validateSafeText,
  validateCollegeCode, validateUpiId, validatePrice,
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
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Password']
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
    res.status(503).json({ error: `The server is not ready: ${problem}.` });
  });
}

// The /uploads route is still used for qr codes
app.use('/uploads', express.static(path.resolve('./uploads')));

// UPI configuration from environment
const CAMPUS_UPI_ID = process.env.CAMPUS_UPI_ID || 'cakecampus@okhdfcbank';
const CAMPUS_UPI_PAYEE_NAME = process.env.CAMPUS_UPI_PAYEE_NAME || 'CakeCampus';

// ponytail: simple in-memory rate limiter — replace with redis if multi-process
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const rateLimit = (windowMs: number, max: number) => (req: express.Request, res: express.Response, next: express.NextFunction) => {
  // Prefer the account: behind a proxy or campus Wi-Fi many students share one IP.
  const key = `${req.path}:${req.customer?.id || req.ip}`;
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return next();
  }
  if (entry.count >= max) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  entry.count++;
  next();
};

// Generate unique human-friendly Order ID e.g. "CC-000123"
const generateOrderId = (): string => {
  return `CC-${crypto.randomInt(100000, 1000000)}`;
};

// Ties a session to the password it was opened with, so changing the password signs out every other device
const passwordStamp = (admin: AdminDocument) =>
  crypto.createHash('sha256').update(admin.passwordHash).digest('hex').slice(0, 16);

const startAdminSession = (res: express.Response, admin: AdminDocument): string => {
  const token = jwt.sign(
    { adminId: admin.id || admin._id, email: admin.email, role: admin.role, pw: passwordStamp(admin) },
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

// Authentication Middleware for Admin
const requireAdminAuth = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  let token = req.cookies?.admin_token;
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7);
  }

  // Backward compatibility with admin password header
  const legacyPassword = req.headers['x-admin-password'];
  if (!token && legacyPassword && legacyPassword === process.env.ADMIN_PASSWORD) {
    req.admin = {
      id: 'legacy-admin',
      name: 'Campus Administrator',
      email: 'admin@cakecampus.edu',
      passwordHash: '',
      role: 'superadmin'
    };
    return next();
  }

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Admin authentication token required.' });
  }

  try {
    const decoded: any = jwt.verify(token, JWT_SECRET);
    // Customer tokens share the same secret, so only accept tokens issued by admin login.
    if (!decoded.adminId) {
      return res.status(401).json({ error: 'Unauthorized: Admin authentication token required.' });
    }
    const admin = await getAdminById(decoded.adminId) || await findAdminByEmail(decoded.email);
    if (!admin) {
      return res.status(401).json({ error: 'Unauthorized: Admin account no longer exists.' });
    }
    if (decoded.pw !== passwordStamp(admin)) {
      return res.status(401).json({ error: 'Your session has ended. Please log in again.' });
    }
    req.admin = admin;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired admin session token.' });
  }
};

// Attaches the customer when a valid token is sent, but lets anonymous requests through
const attachCustomer = async (req: express.Request, _res: express.Response, next: express.NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : req.cookies?.customer_token;
  if (token) {
    try {
      const decoded: any = jwt.verify(token, JWT_SECRET);
      if (decoded.userId) req.customer = await findUserById(decoded.userId) || undefined;
    } catch { /* invalid or expired token: treat as anonymous */ }
  }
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

  try {
    const decoded: any = jwt.verify(token, JWT_SECRET);
    if (!decoded.userId) {
      return res.status(401).json({ error: 'Customer authentication required.' });
    }
    const user = await findUserById(decoded.userId) || await findUserByEmail(decoded.email);
    if (!user) {
      return res.status(401).json({ error: 'Customer account not found.' });
    }
    req.customer = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired customer session token.' });
  }
};

// --- ROUTES ---

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'CakeCampus API',
    paymentMethod: 'UPI_QR'
  });
});

// Config/Public info
app.get('/api/config', async (_req, res) => {
  const deliveryCharge = await getSettingValue('DELIVERY_CHARGE', 50);
  const customUpiQrUrl = await getSettingValue('CUSTOM_UPI_QR_URL', '');
  const campusUpiId = await getSettingValue('CAMPUS_UPI_ID', CAMPUS_UPI_ID);
  const campusUpiPayeeName = await getSettingValue('CAMPUS_UPI_PAYEE_NAME', CAMPUS_UPI_PAYEE_NAME);
  res.json({
    paymentMethod: 'UPI_QR',
    campusUpiId,
    campusUpiPayeeName,
    customUpiQrUrl,
    pickupPoint: 'CakeCampus Point',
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

    const nameV = validateName(identity.name);
    const user = await createOrUpdateGoogleUser({
      email: identity.email,
      name: nameV.valid ? nameV.value : 'Student',
      googleId: identity.sub,
      avatarUrl: identity.picture
    });

    const token = jwt.sign(
      { userId: user.id || user._id, email: user.email, role: 'customer' },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.cookie('customer_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000
    });

    res.json({
      success: true,
      token,
      user: {
        id: user.id || user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        rollNumber: user.rollNumber || '',
        college: user.college || '',
        avatarUrl: user.avatarUrl || '',
        hasPassword: !!user.passwordHash && user.passwordHash.length > 0
      }
    });
  } catch (err: any) {
    console.error('Google auth error:', err);
    res.status(500).json({ error: 'Failed to authenticate with Google.' });
  }
});

// Customer Register with Email & Password
app.post('/api/auth/register', async (req, res) => {
  try {
    const nameV = validateName(req.body.name);
    if (!nameV.valid) return res.status(400).json({ error: getError(nameV) });
    const emailV = validateEmail(req.body.email);
    if (!emailV.valid) return res.status(400).json({ error: getError(emailV) });
    const passV = validatePassword(req.body.password);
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

    const token = jwt.sign(
      { userId: user.id || user._id, email: user.email, role: 'customer' },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.cookie('customer_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000
    });

    res.status(201).json({
      success: true,
      token,
      user: {
        id: user.id || user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        rollNumber: user.rollNumber || '',
        college: user.college || '',
        avatarUrl: user.avatarUrl || '',
        hasPassword: true
      }
    });
  } catch (err: any) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to create customer account.' });
  }
});

// Customer Login with Email & Password
app.post('/api/auth/login', async (req, res) => {
  try {
    const emailV = validateEmail(req.body.email);
    if (!emailV.valid) return res.status(400).json({ error: getError(emailV) });
    const passV = validatePassword(req.body.password);
    if (!passV.valid) return res.status(400).json({ error: getError(passV) });

    const user = await findUserByEmail(emailV.value);
    if (!user) {
      return res.status(401).json({ error: 'No account found with this email. Please register.' });
    }

    if (!user.passwordHash) {
      return res.status(401).json({ error: 'This account was signed up via Google without a password. Please sign in with Google or set a password.' });
    }

    const isMatch = await bcrypt.compare(passV.value, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }

    const token = jwt.sign(
      { userId: user.id || user._id, email: user.email, role: 'customer' },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.cookie('customer_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000
    });

    res.json({
      success: true,
      token,
      user: {
        id: user.id || user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        rollNumber: user.rollNumber || '',
        college: user.college || '',
        avatarUrl: user.avatarUrl || '',
        hasPassword: true
      }
    });
  } catch (err: any) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Failed to log in.' });
  }
});

// Customer Get Profile
app.get('/api/auth/me', requireCustomerAuth, (req, res) => {
  const user = req.customer!;
  res.json({
    success: true,
    user: {
      id: user.id || user._id,
      name: user.name,
      email: user.email,
      phone: user.phone || '',
      rollNumber: user.rollNumber || '',
      college: user.college || '',
      avatarUrl: user.avatarUrl || '',
      hasPassword: !!user.passwordHash && user.passwordHash.length > 0
    }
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
      user: {
        id: updated.id || updated._id,
        name: updated.name,
        email: updated.email,
        phone: updated.phone || '',
        rollNumber: updated.rollNumber || '',
        college: updated.college || '',
        avatarUrl: updated.avatarUrl || '',
        hasPassword: !!updated.passwordHash && updated.passwordHash.length > 0
      }
    });
  } catch (err: any) {
    console.error('Select college error:', err);
    res.status(500).json({ error: 'Failed to update college.' });
  }
});

// Customer Update Profile / Set Password
app.patch('/api/auth/profile', requireCustomerAuth, async (req, res) => {
  try {
    const user = req.customer!;
    const { name, phone, rollNumber, college, password } = req.body;
    const updates: any = {};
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
      const v = validatePassword(password);
      if (!v.valid) return res.status(400).json({ error: getError(v) });
      updates.passwordHash = await bcrypt.hash(v.value, 10);
    }

    const updated = await updateUserProfile(user.id || user._id!, updates);
    if (!updated) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    res.json({
      success: true,
      user: {
        id: updated.id || updated._id,
        name: updated.name,
        email: updated.email,
        phone: updated.phone || '',
        rollNumber: updated.rollNumber || '',
        college: updated.college || '',
        avatarUrl: updated.avatarUrl || '',
        hasPassword: !!updated.passwordHash && updated.passwordHash.length > 0
      }
    });
  } catch (err: any) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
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
    const orders = await getOrdersForCustomer(user.email, user.id || user._id);
    res.json({ success: true, orders });
  } catch (err: any) {
    console.error('Customer orders error:', err);
    res.status(500).json({ error: 'Failed to fetch customer orders.' });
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

    const admin = await findAdminByEmail(emailV.value);
    if (!admin) {
      return res.status(401).json({ error: 'Invalid admin email or password.' });
    }

    const isMatch = await bcrypt.compare(passV.value, admin.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid admin email or password.' });
    }

    const token = startAdminSession(res, admin);

    res.json({
      success: true,
      token,
      admin: {
        id: admin.id || admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role
      }
    });
  } catch (err: any) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'Server error during admin login.' });
  }
});

// Admin Logout
app.post('/api/admin/logout', (_req, res) => {
  res.clearCookie('admin_token');
  res.json({ success: true, message: 'Logged out successfully.' });
});

// Admin Profile Check
app.post('/api/admin/change-password', requireAdminAuth, rateLimit(60_000, 10), async (req, res) => {
  try {
    const admin = req.admin!;
    const currentV = validatePassword(req.body?.currentPassword, 'Current password');
    if (!currentV.valid) return res.status(400).json({ error: getError(currentV) });
    const newV = validatePassword(req.body?.newPassword, 'New password');
    if (!newV.valid) return res.status(400).json({ error: getError(newV) });
    if (newV.value.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    // 400, not 401: a mistyped password shouldn't sign the admin out
    if (!await bcrypt.compare(currentV.value, admin.passwordHash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    if (newV.value === currentV.value) return res.status(400).json({ error: 'Choose a password different from the current one.' });

    const updated = await updateAdminPassword(String(admin.id || admin._id), newV.value);
    if (!updated) return res.status(404).json({ error: 'Admin account not found.' });
    res.json({ success: true, token: startAdminSession(res, updated) });
  } catch (err: any) {
    console.error('Admin password change error:', err);
    res.status(500).json({ error: 'The password was not changed. Please try again.' });
  }
});

app.get('/api/admin/me', requireAdminAuth, (req, res) => {
  const admin = req.admin!;
  res.json({
    success: true,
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
    res.status(500).json({ error: 'Failed to retrieve colleges.' });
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
    res.status(500).json({ error: err.message || 'Failed to add college.' });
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
    res.status(500).json({ error: err.message || 'Failed to delete college.' });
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
    res.status(500).json({ error: 'Failed to retrieve cake catalog.' });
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
    res.status(500).json({ error: 'Failed to retrieve cake.' });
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
    res.status(500).json({ error: 'Failed to load photo.' });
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
    res.status(500).json({ error: 'Failed to save the photo. Please try again.' });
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
    const dietary = sanitize(req.body.dietary) || 'eggless';
    if (!['eggless', 'egg'].includes(dietary)) return res.status(400).json({ error: 'Dietary must be "eggless" or "egg".' });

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
      dietary: dietary as 'eggless' | 'egg',
      isAvailable: req.body.isAvailable !== false
    });
    res.status(201).json({
      success: true,
      cake: created
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to create cake.' });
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
    if (body.dietary !== undefined) {
      if (!['eggless', 'egg'].includes(body.dietary)) return res.status(400).json({ error: 'Dietary must be "eggless" or "egg".' });
      updates.dietary = body.dietary;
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
    res.status(500).json({ error: err.message || 'Failed to update cake.' });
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
    res.status(500).json({ error: err.message || 'Failed to delete cake.' });
  }
});

// --- ORDER & PAYMENT ROUTES ---

// Copies a paid (or submitted) order to Google Sheets and Notion
const mirrorOrder = async (order: OrderDocument) => {
  await appendToGoogleSheet(order);

  if (order.notion?.pageId) {
    await updateNotionOrderStatus(order.notion.pageId, order.status, { utr: order.payment.utr })
      .catch(err => console.error('Notion UTR update error:', err));
  } else {
    await createNotionOrderRow(order).then(notionRes => {
      if (notionRes.pageId) {
        return updateOrderStatusInDb(order.orderId, undefined, undefined, {
          pageId: notionRes.pageId,
          pageUrl: notionRes.pageUrl
        }).catch(err => console.error('Error saving Notion pageId to order:', err));
      }
    }).catch(err => console.error('Notion async mirror error on payment submit:', err));
  }
};

// Confirms the order if Razorpay has the money, then tells everyone. Safe to call repeatedly.
// Awaited because Vercel may freeze the function once the response is sent.
const settleRazorpayOrder = async (razorpayOrderId: string) => {
  const order = await confirmRazorpayOrder(razorpayOrderId);
  if (!order) return;
  await Promise.all([
    sendOrderConfirmedWhatsApp(order),
    sendPaymentConfirmationEmails(order).catch(err => console.error('Email dispatch error on payment:', err)),
    mirrorOrder(order)
  ]);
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
    const razorpayOrderId = req.body?.payload?.order?.entity?.id;
    if (req.body?.event === 'order.paid' && razorpayOrderId) await settleRazorpayOrder(razorpayOrderId);
    res.json({ received: true });
  } catch (err) {
    console.error('Razorpay webhook error:', err);
    res.status(500).json({ error: 'Please retry.' }); // Razorpay sends it again later
  }
});

// The checkout page asks this after Razorpay closes. Order IDs are guessable, so return no order details.
app.post('/api/orders/:orderId/check-payment', rateLimit(60_000, 30), async (req, res) => {
  try {
    let order = await findOrderByOrderId(String(req.params.orderId));
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.payment.razorpayOrderId && order.payment.verificationStatus !== 'VERIFIED') {
      await settleRazorpayOrder(order.payment.razorpayOrderId);
      order = await findOrderByOrderId(order.orderId);
    }
    res.json({ paid: order?.payment.verificationStatus === 'VERIFIED' });
  } catch (err) {
    console.error('Payment check error:', err);
    res.status(500).json({ error: 'Could not check the payment.' });
  }
});

// 3. POST /api/orders - Create Order
app.post('/api/orders', attachCustomer, rateLimit(60_000, 5), async (req, res) => {
  try {
    const { customer, cakeMessage, pickupDate, pickupPoint, college, items } = req.body;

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
    const cutoffCheck = checkPickupCutoff(dateV.value);
    if (!cutoffCheck.isValid) {
      return res.status(400).json({ 
        error: cutoffCheck.reason || 'Orders for this date close at 6:00 PM the previous day.' 
      });
    }

    // Validate cake message
    const msgV = validateCakeMessage(cakeMessage);
    if (!msgV.valid) return res.status(400).json({ error: getError(msgV) });

    // Validate college
    const collegeV = validateCollege(college || customer?.college, false);
    if (!collegeV.valid) return res.status(400).json({ error: getError(collegeV) });

    // Validate pickup point
    const ppV = validateSafeText(pickupPoint, 'Pickup point', 150);
    if (!ppV.valid) return res.status(400).json({ error: getError(ppV) });

    // Business Rule: Recalculate and validate pricing & items server-side
    let calculatedOrder;
    try {
      calculatedOrder = await validateAndCalculateOrder(items);
    } catch (valErr: any) {
      return res.status(400).json({ error: valErr?.message || 'Invalid order items.' });
    }

    const activeUpiId = await getSettingValue('CAMPUS_UPI_ID', CAMPUS_UPI_ID);
    const activePayeeName = await getSettingValue('CAMPUS_UPI_PAYEE_NAME', CAMPUS_UPI_PAYEE_NAME);
    const customUpiQrUrl = await getSettingValue('CUSTOM_UPI_QR_URL', '');

    let orderId = generateOrderId();
    while (await findOrderByOrderId(orderId)) orderId = generateOrderId();
    const upiNote = `CakeCampus ${orderId}`;
    const upiQrString = customUpiQrUrl || `upi://pay?pa=${encodeURIComponent(activeUpiId)}&pn=${encodeURIComponent(activePayeeName)}&am=${calculatedOrder.totalAmount}&cu=INR&tn=${encodeURIComponent(upiNote)}`;

    // Build MongoDB Order Document
    const orderDoc: OrderDocument = {
      orderId,
      userId: req.customer?.id || req.customer?._id,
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
      pickupPoint: ppV.value || 'CakeCampus Point',
      items: calculatedOrder.items,
      itemsTotal: calculatedOrder.itemsTotal,
      deliveryCharge: calculatedOrder.deliveryCharge,
      totalAmount: calculatedOrder.totalAmount,
      status: 'PAYMENT_PENDING',
      payment: {
        method: 'UPI_QR',
        upiId: activeUpiId,
        payeeName: activePayeeName,
        upiNote,
        verificationStatus: 'PENDING'
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Save in MongoDB (Source of truth)
    const savedOrder = await saveOrder(orderDoc);

    res.status(201).json({
      success: true,
      orderId: savedOrder.orderId,
      order: savedOrder,
      totalAmount: savedOrder.totalAmount,
      upiQrString,
      customUpiQrUrl: customUpiQrUrl || undefined,
      upiId: activeUpiId,
      payeeName: activePayeeName,
      upiNote,
      razorpay: Boolean(razorpay),
      pickupDate: dateV.value,
      pickupPoint: savedOrder.pickupPoint
    });
  } catch (err: any) {
    console.error('Create order error:', err);
    res.status(500).json({ error: err?.message || 'Server error while creating order.' });
  }
});

// 4. GET /api/orders/:orderId/payment - Get payment instructions for an order
app.get('/api/orders/:orderId/payment', async (req, res) => {
  try {
    let order = await findOrderByOrderId(req.params.orderId);
    if (order?.status === 'PAYMENT_PENDING' && order.payment.razorpayOrderId) {
      // They may have paid already without us hearing about it
      await settleRazorpayOrder(order.payment.razorpayOrderId);
      order = await findOrderByOrderId(order.orderId);
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    const closed = paymentClosedReason(order.status, order.pickupDate);
    if (closed) return res.status(400).json({ error: closed });
    const activeUpiId = await getSettingValue('CAMPUS_UPI_ID', order.payment.upiId || CAMPUS_UPI_ID);
    const activePayeeName = await getSettingValue('CAMPUS_UPI_PAYEE_NAME', order.payment.payeeName || CAMPUS_UPI_PAYEE_NAME);
    const customUpiQrUrl = await getSettingValue('CUSTOM_UPI_QR_URL', '');
    const upiQrString = customUpiQrUrl || `upi://pay?pa=${encodeURIComponent(activeUpiId)}&pn=${encodeURIComponent(activePayeeName)}&am=${order.totalAmount}&cu=INR&tn=${encodeURIComponent(order.payment.upiNote)}`;

    res.json({
      success: true,
      orderId: order.orderId,
      totalAmount: order.totalAmount,
      upiId: activeUpiId,
      payeeName: activePayeeName,
      upiNote: order.payment.upiNote,
      upiQrString,
      customUpiQrUrl: customUpiQrUrl || undefined,
      verificationStatus: order.payment.verificationStatus,
      // A rejected order was paid by QR, and that money may have left the account: correct the proof, don't charge again
      razorpay: order.status === 'PAYMENT_PENDING' ? await razorpayCheckout(order) : undefined,
      status: order.status
    });
  } catch (err: any) {
    console.error('Payment details error:', err);
    res.status(500).json({ error: 'Failed to get payment details.' });
  }
});

// Payment proof uploads are now handled directly by the client using Firebase Cloud Storage.

// 5. POST /api/orders/:orderId/payment-proof - Submit UTR + screenshot URL
app.post('/api/orders/:orderId/payment-proof', attachCustomer, rateLimit(60_000, 10), async (req, res) => {
  try {
    const { orderId } = req.params;
    const utrV = validateUtr(req.body.utr);
    if (!utrV.valid) return res.status(400).json({ error: getError(utrV) });
    const screenshotV = validateUrl(req.body.screenshotUrl, true);
    if (!screenshotV.valid) {
      return res.status(400).json({ error: 'Payment screenshot is required to complete order submission.' });
    }

    const order = await findOrderByOrderId(orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    // No cutoff check here: by now the customer has sent the money, so the proof must be recorded
    if (order.status === 'PAYMENT_REJECTED') {
      const me = req.customer;
      const isOwner = me && (order.userId === String(me.id || me._id) || order.customer.email.toLowerCase() === me.email.toLowerCase());
      if (!isOwner) return res.status(403).json({ error: 'Please sign in to the account that placed this order to resubmit payment.' });
    } else if (order.status !== 'PAYMENT_PENDING') {
      return res.status(400).json({ error: `Payment proof already submitted for this order (status: ${order.status}).` });
    }

    // Duplicate UTR check
    const existingWithUtr = await findOrderByUtr(utrV.value);
    if (existingWithUtr && existingWithUtr.orderId !== orderId) {
      return res.status(400).json({ error: 'This UTR has already been used for another order. Please check your transaction details.' });
    }

    const updated = await updateOrderStatusInDb(orderId, 'PAYMENT_SUBMITTED', {
      utr: utrV.value,
      screenshotUrl: screenshotV.value,
      submittedAt: new Date().toISOString(),
      rejectionReason: '',
      verificationStatus: 'SUBMITTED'
    });

    if (!updated) {
      return res.status(500).json({ error: 'Could not save your payment details. Please try again.' });
    }
    // Awaited because Vercel may freeze the function once the response is sent
    await mirrorOrder(updated);

    res.json({
      success: true,
      message: 'Payment proof submitted. Awaiting admin verification.',
      order: updated
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to submit payment proof.' });
  }
});

// 6. PATCH /api/admin/orders/:orderId/verify-payment - Admin verify or reject payment
app.patch('/api/admin/orders/:orderId/verify-payment', requireAdminAuth, async (req, res) => {
  try {
    const { orderId } = req.params;
    const { decision, rejectionReason } = req.body;

    if (!decision || !['VERIFY', 'REJECT'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be "VERIFY" or "REJECT".' });
    }

    const order = await findOrderByOrderId(orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    if (order.status !== 'PAYMENT_SUBMITTED') {
      return res.status(400).json({ error: `Cannot verify/reject order with status "${order.status}". Expected PAYMENT_SUBMITTED.` });
    }

    const adminId = req.admin?.id || req.admin?._id || 'admin';

    if (decision === 'VERIFY') {
      const updated = await updateOrderStatusInDb(orderId, 'PAID_VERIFIED', {
        verifiedAt: new Date().toISOString(),
        verifiedByAdminId: adminId,
        verificationStatus: 'VERIFIED'
      });
      if (!updated) return res.status(500).json({ error: 'Failed to save payment verification.' });

      if (updated.notion?.pageId) {
        await updateNotionOrderStatus(updated.notion.pageId, 'PAID_VERIFIED')
          .catch(err => console.error('Notion verify error:', err));
      }

      await sendPaymentConfirmationEmails(updated).catch(err =>
        console.error('Email dispatch error on verify:', err)
      );
      await sendOrderConfirmedWhatsApp(updated);

      return res.json({ success: true, message: 'Payment verified.', order: updated });
    } else {
      const reasonV = validateSafeText(rejectionReason, 'Rejection reason', 500);
      const updated = await updateOrderStatusInDb(orderId, 'PAYMENT_REJECTED', {
        rejectionReason: (reasonV.valid ? reasonV.value : '') || 'Payment could not be verified.',
        verificationStatus: 'REJECTED'
      });
      if (!updated) return res.status(500).json({ error: 'Failed to save payment rejection.' });

      if (updated.notion?.pageId) {
        await updateNotionOrderStatus(updated.notion.pageId, 'PAYMENT_REJECTED')
          .catch(err => console.error('Notion reject error:', err));
      }

      return res.json({ success: true, message: 'Payment rejected.', order: updated });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Payment verification failed.' });
  }
});

// Admin settings endpoints
app.get('/api/admin/settings', requireAdminAuth, async (_req, res) => {
  const deliveryCharge = await getSettingValue('DELIVERY_CHARGE', 50);
  const customUpiQrUrl = await getSettingValue('CUSTOM_UPI_QR_URL', '');
  const campusUpiId = await getSettingValue('CAMPUS_UPI_ID', CAMPUS_UPI_ID);
  const campusUpiPayeeName = await getSettingValue('CAMPUS_UPI_PAYEE_NAME', CAMPUS_UPI_PAYEE_NAME);
  res.json({
    success: true,
    settings: [
      { key: 'DELIVERY_CHARGE', value: deliveryCharge, currency: 'INR' },
      { key: 'CUSTOM_UPI_QR_URL', value: customUpiQrUrl },
      { key: 'CAMPUS_UPI_ID', value: campusUpiId },
      { key: 'CAMPUS_UPI_PAYEE_NAME', value: campusUpiPayeeName }
    ]
  });
});

app.patch('/api/admin/settings/delivery-charge', requireAdminAuth, async (req, res) => {
  const priceV = validatePrice(req.body.value, 'Delivery charge');
  if (!priceV.valid) return res.status(400).json({ error: getError(priceV) });
  await setSettingValue('DELIVERY_CHARGE', priceV.value, 'INR');
  res.json({ success: true, message: `Delivery charge updated to ₹${priceV.value}.` });
});

// Admin Payment & QR Management Routes
// (QR images stored as base64 in MongoDB — no local uploads dir needed)

app.get('/api/admin/payments/config', requireAdminAuth, async (_req, res) => {
  try {
    const campusUpiId = await getSettingValue('CAMPUS_UPI_ID', CAMPUS_UPI_ID);
    const campusUpiPayeeName = await getSettingValue('CAMPUS_UPI_PAYEE_NAME', CAMPUS_UPI_PAYEE_NAME);
    const customUpiQrUrl = await getSettingValue('CUSTOM_UPI_QR_URL', '');
    const dynamicUpiIntent = `upi://pay?pa=${encodeURIComponent(campusUpiId)}&pn=${encodeURIComponent(campusUpiPayeeName)}&cu=INR`;
    const dynamicQrPreview = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(dynamicUpiIntent)}`;

    res.json({
      success: true,
      campusUpiId,
      campusUpiPayeeName,
      customUpiQrUrl,
      dynamicQrPreview,
      defaultUpiId: CAMPUS_UPI_ID,
      defaultPayeeName: CAMPUS_UPI_PAYEE_NAME,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to load payment configuration.' });
  }
});

app.post('/api/admin/payments/config', requireAdminAuth, async (req, res) => {
  try {
    const { campusUpiId, campusUpiPayeeName, customUpiQrUrl } = req.body;
    // Validate everything first so a bad field can't leave settings half-saved
    const updates: Record<string, string> = {};
    if (campusUpiId !== undefined) {
      const v = validateUpiId(campusUpiId, true);
      if (!v.valid) return res.status(400).json({ error: getError(v) });
      updates.CAMPUS_UPI_ID = v.value;
    }
    if (campusUpiPayeeName !== undefined) {
      const v = validateSafeText(campusUpiPayeeName, 'Payee name', 100, true);
      if (!v.valid) return res.status(400).json({ error: getError(v) });
      updates.CAMPUS_UPI_PAYEE_NAME = v.value;
    }
    // An uploaded QR is stored as a data: URL and sent back unchanged by the form; that is not a URL edit
    if (customUpiQrUrl !== undefined && customUpiQrUrl !== await getSettingValue('CUSTOM_UPI_QR_URL', '')) {
      const v = validateUrl(customUpiQrUrl);
      if (!v.valid) return res.status(400).json({ error: getError(v) });
      updates.CUSTOM_UPI_QR_URL = v.value;
    }
    for (const [key, value] of Object.entries(updates)) await setSettingValue(key, value);
    res.json({ success: true, message: 'Payment settings saved successfully.' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update payment settings.' });
  }
});

app.post('/api/admin/payments/qr-upload', requireAdminAuth, async (req, res) => {
  try {
    const imageData = String(req.body?.imageData || '');
    const match = imageData.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return res.status(400).json({ error: 'QR image must be a JPEG, PNG, or WebP image.' });
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'QR image too large (max 5MB).' });
    }
    // Store base64 data URL directly in MongoDB — survives redeployments since no local disk is used
    await setSettingValue('CUSTOM_UPI_QR_URL', imageData);

    res.status(201).json({
      success: true,
      message: 'Custom UPI QR image uploaded and activated successfully.',
      qrUrl: imageData
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to save QR image.' });
  }
});

app.delete('/api/admin/payments/qr-custom', requireAdminAuth, async (_req, res) => {
  try {
    await setSettingValue('CUSTOM_UPI_QR_URL', '');
    res.json({ success: true, message: 'Reverted to dynamically generated UPI QR code.' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to reset QR image.' });
  }
});

// Admin manual trigger to send customer confirmation email
app.post('/api/admin/orders/:orderId/send-confirmation-email', requireAdminAuth, async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await findOrderByOrderId(orderId);
    if (!order) {
      return res.status(404).json({ error: `Order "${orderId}" not found.` });
    }

    const { customerSent, adminSent } = await sendPaymentConfirmationEmails(order, true);
    if (!customerSent) {
      return res.status(502).json({ error: `Email to ${order.customer.email} could not be sent. Check the email service settings.` });
    }
    res.json({
      success: true,
      message: `Confirmation email sent successfully to ${order.customer.email}`,
      customerSent,
      adminSent
    });
  } catch (err: any) {
    console.error('Send confirmation email error:', err);
    res.status(500).json({ error: err.message || 'Failed to dispatch confirmation email.' });
  }
});

// 6. GET /api/orders/track - Order tracking (Order ID + Phone/Email)
app.get('/api/orders/track', async (req, res) => {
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
        payment: order.payment,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt
      }
    });
  } catch (err: any) {
    console.error('Order tracking error:', err);
    res.status(500).json({ error: 'Failed to retrieve order tracking info.' });
  }
});

// 7. GET /api/admin/orders - Admin list all orders (Protected by JWT Auth)
app.get('/api/admin/orders', requireAdminAuth, async (req, res) => {
  try {
    let orders = await getAllOrders();
    const { pickupDate, status } = req.query;

    if (pickupDate) {
      orders = orders.filter(o => {
        const dStr = typeof o.pickupDate === 'string' 
          ? o.pickupDate.split('T')[0] 
          : new Date(o.pickupDate).toISOString().split('T')[0];
        return dStr === String(pickupDate);
      });
    }

    if (status && status !== 'ALL') {
      orders = orders.filter(o => o.status === status);
    }

    res.json(orders);
  } catch (err: any) {
    console.error('Admin fetch orders error:', err);
    res.status(500).json({ error: 'Failed to fetch admin orders.' });
  }
});

// DELETE /api/admin/orders - Delete selected orders
app.delete('/api/admin/orders', requireAdminAuth, async (req, res) => {
  try {
    const { orderIds } = req.body;
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ error: 'orderIds array is required' });
    }
    const success = await deleteOrdersInDb(orderIds);
    if (!success) {
      return res.status(500).json({ error: 'Failed to delete orders' });
    }
    res.json({ message: 'Orders deleted successfully' });
  } catch (err: any) {
    console.error('Admin delete orders error:', err);
    res.status(500).json({ error: 'Failed to delete orders.' });
  }
});

// 8. PATCH /api/admin/orders/:orderId/status - Update order status (Protected by JWT Auth)
app.patch('/api/admin/orders/:orderId/status', requireAdminAuth, async (req, res) => {
  try {
    const { orderId } = req.params;
    const { status } = req.body;

    const validStatuses: OrderStatus[] = [
      'PAYMENT_PENDING', 
      'PAYMENT_SUBMITTED', 
      'PAID_VERIFIED', 
      'PAYMENT_REJECTED', 
      'PREPARING', 
      'READY_FOR_PICKUP', 
      'COMPLETED', 
      'CANCELLED'
    ];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ 
        error: `Invalid status "${status}". Allowed values: ${validStatuses.join(', ')}` 
      });
    }

    const order = await findOrderByOrderId(orderId);
    if (!order) {
      return res.status(404).json({ error: `Order "${orderId}" not found.` });
    }

    // Keep the payment record in step when admin uses the status dropdown instead of Verify/Reject
    const paymentUpdates = status === 'PAID_VERIFIED'
      ? { verificationStatus: 'VERIFIED' as const, verifiedAt: new Date().toISOString(), verifiedByAdminId: req.admin?.id || req.admin?._id }
      : status === 'PAYMENT_REJECTED'
      ? { verificationStatus: 'REJECTED' as const }
      : undefined;
    const updated = await updateOrderStatusInDb(orderId, status, paymentUpdates);
    if (!updated) {
      return res.status(500).json({ error: 'Failed to update order status in database.' });
    }

    // Automatically send confirmation email when status is set to COMPLETED or PAID_VERIFIED
    if (status === 'COMPLETED' || status === 'PAID_VERIFIED') {
      await sendPaymentConfirmationEmails(updated).then(mailRes => {
        console.log(`✉️ Automatic confirmation email sent for order ${orderId} (${status}): customer=${mailRes.customerSent}`);
      }).catch(mailErr => {
        console.error('Automatic email sending error:', mailErr);
      });
    }
    if (status === 'PAID_VERIFIED' && order.status !== status) await sendOrderConfirmedWhatsApp(updated);

    // Mirror status update to Notion database row
    if (updated.notion?.pageId) {
      await updateNotionOrderStatus(updated.notion.pageId, status).catch(err =>
        console.error('Admin status update Notion error:', err)
      );
    }

    res.json({
      success: true,
      message: `Order status updated to ${status}`,
      order: updated
    });
  } catch (err: any) {
    console.error('Admin update status error:', err);
    res.status(500).json({ error: 'Failed to update order status.' });
  }
});

// Serve frontend production build from dist/ directory if present
const distDir = path.resolve('./dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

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
