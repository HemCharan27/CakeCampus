import mongoose, { Schema, Model } from 'mongoose';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { CakeDocument, OrderDocument, OrderStatus, AdminDocument, CustomerUserDocument, CollegeDocument } from './types.js';
import { INITIAL_CAKES } from './seedData.js';
import { withTimeout } from './withTimeout.js';

// --- Mongoose Schemas ---
const UserSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, index: true },
  phone: { type: String },
  rollNumber: { type: String },
  college: { type: String },
  passwordHash: { type: String },
  googleId: { type: String },
  avatarUrl: { type: String },
  role: { type: String, default: 'customer' },
  emailConfirmed: { type: Boolean }, // Google has proven that this person owns the email
  sessionVersion: { type: Number } // raised to sign out every device; missing means 0
}, { timestamps: true });

const CollegeSchema = new Schema({
  name: { type: String, required: true },
  code: { type: String, required: true, unique: true, index: true },
  location: { type: String, default: '' },
  pickupPoint: { type: String, default: 'CakeCampus Point' },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

const CakeSchema = new Schema({
  name: { type: String, required: true },
  description: { type: String, default: '' },
  images: [{ type: String }],
  isAvailable: { type: Boolean, default: true },
  category: { type: String, default: 'General' },
  itemType: { type: String, enum: ['cake', 'biscuit'], default: 'cake' },
  dietary: { type: String, enum: ['eggless', 'egg'] },
  weights: [
    {
      key: { type: String, required: true },
      price: { type: Number, required: true },
    }
  ],
  flavours: [
    {
      key: { type: String, required: true },
      extra: { type: Number, default: 0 },
    }
  ],
  toppings: [
    {
      key: { type: String, required: true },
      extra: { type: Number, default: 0 },
    }
  ],
  addOns: [
    {
      key: { type: String, required: true },
      extra: { type: Number, default: 0 },
    }
  ]
}, { timestamps: true });

const AdminSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, index: true },
  passwordHash: { type: String, required: true },
  role: { type: String, default: 'admin' }
}, { timestamps: true });

const SettingsSchema = new Schema({
  key: { type: String, required: true, unique: true, index: true },
  value: { type: Schema.Types.Mixed, required: true },
  currency: { type: String },
  updatedAt: { type: Date, default: Date.now }
});

const OrderSchema = new Schema({
  orderId: { type: String, required: true, unique: true, index: true },
  userId: { type: String, index: true },
  clientRequestId: { type: String }, // sent by the checkout page, so a repeated request can't make a second order
  customer: {
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, required: true },
    rollNumber: { type: String, required: true },
    college: { type: String }
  },
  college: { type: String },
  cakeMessage: { type: String, default: '' },
  pickupDate: { type: Date, required: true },
  pickupPoint: { type: String, default: 'CakeCampus Point' },
  items: [
    {
      cakeId: { type: Schema.Types.Mixed, required: true },
      cakeNameSnapshot: { type: String, required: true },
      image: { type: String },
      weightKey: { type: String, required: true },
      weightPriceSnapshot: { type: Number, required: true },
      flavourKey: { type: String, required: true },
      flavourExtraSnapshot: { type: Number, default: 0 },
      toppingKeys: [{ type: String }],
      toppingsExtraSnapshot: { type: Number, default: 0 },
      addOnKeys: [{ type: String }],
      addOnsExtraSnapshot: { type: Number, default: 0 },
      unitPrice: { type: Number, required: true },
      qty: { type: Number, required: true, default: 1 },
      lineTotal: { type: Number, required: true }
    }
  ],
  itemsTotal: { type: Number, required: true },
  deliveryCharge: { type: Number, default: 50 },
  totalAmount: { type: Number, required: true },
  status: { 
    type: String, 
    enum: ['PAYMENT_PENDING', 'PAYMENT_SUBMITTED', 'PAID_VERIFIED', 'PAYMENT_REJECTED', 'PREPARING', 'READY_FOR_PICKUP', 'COMPLETED', 'CANCELLED'],
    default: 'PAYMENT_PENDING'
  },
  payment: {
    method: { type: String, default: 'UPI_QR' }, // orders from before Razorpay
    upiId: { type: String },
    utr: { type: String },
    razorpayOrderId: { type: String },
    razorpayPaymentId: { type: String },
    submittedAt: { type: Date },
    verifiedAt: { type: Date },
    verifiedByAdminId: { type: String },
    rejectionReason: { type: String },
    late: { type: Boolean }, // paid after the 6 PM cutoff
    test: { type: Boolean }, // made with Razorpay's test keys: no real money
    verificationStatus: { type: String, enum: ['PENDING', 'SUBMITTED', 'VERIFIED', 'REJECTED'], default: 'PENDING' }
  },
  notion: {
    pageId: { type: String },
    pageUrl: { type: String },
    syncedAt: { type: Date }
  },
  emailSentToCustomer: { type: Boolean, default: false },
  emailSentToAdmin: { type: Boolean, default: false },
  whatsappSent: { type: Boolean },
  refundNoticeSent: { type: Boolean }
}, { timestamps: true });
OrderSchema.index({ createdAt: -1 });
OrderSchema.index({ userId: 1, clientRequestId: 1 }, { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } });

export const UserModel: Model<any> = mongoose.models.User || mongoose.model('User', UserSchema);
export const CakeModel: Model<any> = mongoose.models.Cake || mongoose.model('Cake', CakeSchema);
export const AdminModel: Model<any> = mongoose.models.Admin || mongoose.model('Admin', AdminSchema);
export const SettingsModel: Model<any> = mongoose.models.Setting || mongoose.model('Setting', SettingsSchema);
export const CollegeModel: Model<any> = mongoose.models.College || mongoose.model('College', CollegeSchema);
export const OrderModel: Model<any> = mongoose.models.Order || mongoose.model('Order', OrderSchema);

// An index that can't be built (e.g. old data breaks it) must not stop the site
for (const model of [UserModel, CakeModel, AdminModel, SettingsModel, CollegeModel, OrderModel]) {
  model.on('index', (err) => err && console.error(`Index problem on ${model.modelName}:`, err.message || err));
}

// Request counts shared by every server instance. MongoDB removes them once they expire.
const RateLimitModel: Model<any> = mongoose.models.RateLimit || mongoose.model<any>('RateLimit', new Schema({
  _id: { type: String },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, expires: 0 }
}, { versionKey: false }));
RateLimitModel.on('index', (err) => err && console.error('Index problem on RateLimit:', err.message || err));

// Photos live apart from the cakes so the menu stays small enough to send in one response
const ImageSchema = new Schema({
  _id: { type: String },
  data: { type: Buffer, required: true }
}, { timestamps: true });
const ImageModel: Model<any> = mongoose.models.Image || mongoose.model<any>('Image', ImageSchema);

// --- Local File Persistence ---
const dataDir = path.resolve(process.env.DATA_DIR || './data');
const cakesFile = path.join(dataDir, 'cakes.json');
const ordersFile = path.join(dataDir, 'orders.json');
const adminsFile = path.join(dataDir, 'admins.json');
const usersFile = path.join(dataDir, 'users.json');
const settingsFile = path.join(dataDir, 'settings.json');
const collegesFile = path.join(dataDir, 'colleges.json');

const readLocal = <T = any>(file: string): T[] => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
const writeLocal = (file: string, rows: unknown[]) => fs.writeFileSync(file, JSON.stringify(rows, null, 2));
// Same error code as MongoDB, so callers handle both stores the same way
const duplicateError = (what: string) => Object.assign(new Error(`Duplicate ${what}`), { code: 11000 });
const withId = <T>(doc: any): T => ({ ...doc, _id: String(doc._id), id: String(doc._id) });

export const INITIAL_COLLEGES: Omit<CollegeDocument, '_id' | 'id'>[] = [
  {
    name: 'IIT Bombay',
    code: 'IITB',
    location: 'Powai, Mumbai',
    pickupPoint: 'SAC Ground Floor Counter',
    isActive: true
  },
  {
    name: 'BITS Pilani (Hyderabad Campus)',
    code: 'BITS-HYD',
    location: 'Jawahar Nagar, Hyderabad',
    pickupPoint: 'Student Activity Center (SAC)',
    isActive: true
  },
  {
    name: 'NIT Warangal',
    code: 'NITW',
    location: 'Kazipet, Warangal',
    pickupPoint: 'Student Food Court & SAC',
    isActive: true
  },
  {
    name: 'IIT Madras',
    code: 'IITM',
    location: 'Guindy, Chennai',
    pickupPoint: 'Himalaya Food Court Point',
    isActive: true
  },
  {
    name: 'VNR VJIET',
    code: 'VNRVJIET',
    location: 'Bachupally, Hyderabad',
    pickupPoint: 'CakeCampus Point (Canteen Gate)',
    isActive: true
  }
];

if (!process.env.VERCEL) fs.mkdirSync(dataDir, { recursive: true }); // Vercel's disk is read-only

let isMongoConnected = false;

// Once connected to MongoDB, a failed read or write is thrown, never answered from the local files:
// an empty list or a missing account would look like a real answer.

// --- Settings Helpers (with simple in-process cache) ---
let settingsCache: Record<string, { value: any; ts: number }> = {};
const SETTINGS_CACHE_TTL = 30 * 1000; // short: other server instances must pick up a changed price quickly

/** Throws when the settings can't be read; the default is only for a setting that was never saved. */
export const getSettingValue = async (key: string, defaultValue: any = null): Promise<any> => {
  let cached = settingsCache[key];
  if (!cached || Date.now() - cached.ts >= SETTINGS_CACHE_TTL) {
    const found = isMongoConnected
      ? await SettingsModel.findOne({ key }).lean()
      : readLocal(settingsFile).find((s: any) => s.key === key);
    cached = settingsCache[key] = { value: found?.value, ts: Date.now() };
  }
  return cached.value ?? defaultValue;
};

export const setSettingValue = async (key: string, value: any, currency?: string): Promise<void> => {
  if (isMongoConnected) {
    await SettingsModel.findOneAndUpdate(
      { key },
      { $set: { key, value, currency, updatedAt: new Date() } },
      { upsert: true }
    );
  } else {
    const all = readLocal(settingsFile).filter((s: any) => s.key !== key);
    writeLocal(settingsFile, [...all, { key, value, currency, updatedAt: new Date().toISOString() }]);
  }
  settingsCache[key] = { value, ts: Date.now() };
};

// --- Rate limits ---
const localHits = new Map<string, { count: number; expiresAt: number }>();
let countLocallyUntil = 0; // after a database error, so a login doesn't wait for it several times

/** Adds `by` to this key's count for the current time window and returns the new count. Never throws. */
export const countHit = async (key: string, windowMs: number, by = 1): Promise<number> => {
  const window = Math.floor(Date.now() / windowMs);
  const id = `${key}:${window}`;
  const expiresAt = (window + 1) * windowMs;
  if (isMongoConnected && Date.now() > countLocallyUntil) {
    const bump = () => RateLimitModel.findOneAndUpdate(
      { _id: id },
      { $inc: { count: by }, $setOnInsert: { expiresAt: new Date(expiresAt) } },
      { upsert: true, returnDocument: 'after' }
    ).lean();
    try {
      // Two first requests at once can both try to insert: the loser counts again
      const doc: any = await withTimeout(bump().catch((e: any) => { if (e?.code === 11000) return bump(); throw e; }), 2000);
      return doc.count;
    } catch (e: any) {
      countLocallyUntil = Date.now() + 10_000;
      console.error('Rate limit store error, counting on this server only:', e?.message || e);
    }
  }
  if (localHits.size > 5000) for (const [k, v] of localHits) if (v.expiresAt < Date.now()) localHits.delete(k);
  const entry = localHits.get(id) || { count: 0, expiresAt };
  entry.count += by;
  localHits.set(id, entry);
  return entry.count;
};

// --- Connection & first-time setup ---
export const connectDatabase = async (): Promise<boolean> => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('ℹ️ No MONGODB_URI provided. Running with integrated resilient store.');
    await ensureLocalSeed();
    if (!readLocal(adminsFile).length) console.error(NO_ADMIN);
    return false;
  }
  try {
    mongoose.set('bufferTimeoutMS', 4000);
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 4000,
      connectTimeoutMS: 5000,
      // A database that stops answering must not leave customers waiting: give up after one try of 5 s.
      // Without a second try, connections that went stale while the server slept must not be reused.
      socketTimeoutMS: 5000,
      retryReads: false,
      maxIdleTimeMS: 60_000
    });
    isMongoConnected = true;
    console.log('✅ Connected to MongoDB successfully.');
    await seedMongoCakesOnce(); // before the admin, whose existence counts as "already set up"
    await seedMongoCollegesIfEmpty();
    await seedDefaultAdmin();
    return true;
  } catch (err: any) {
    console.warn(`⚠️ MongoDB connection error (${err?.message || err}). Falling back to local store.`);
    isMongoConnected = false;
    await ensureLocalSeed();
    return false;
  }
};

const NO_ADMIN = '⚠️ There is no admin account, and ADMIN_DEFAULT_PASSWORD is not set, so none was created. Set it and restart to be able to log in to /admin.';

// The first admin's password comes only from the environment. Without it there is no admin account.
const firstAdmin = async () => process.env.ADMIN_DEFAULT_PASSWORD ? {
  name: 'Campus Administrator',
  email: 'admin@cakecampus.edu',
  passwordHash: await bcrypt.hash(process.env.ADMIN_DEFAULT_PASSWORD.trim(), 10),
  role: 'superadmin' as const
} : null;

const ensureLocalSeed = async () => {
  const now = new Date().toISOString();
  if (!fs.existsSync(cakesFile)) {
    writeLocal(cakesFile, INITIAL_CAKES.map((cake, idx) => ({
      _id: `cake-${idx + 1}`,
      id: cake.id || `cake-${idx + 1}`,
      ...cake,
      createdAt: now,
      updatedAt: now
    })));
  }
  if (!fs.existsSync(collegesFile)) {
    writeLocal(collegesFile, INITIAL_COLLEGES.map((college, idx) => ({
      _id: `college-${idx + 1}`,
      id: `college-${idx + 1}`,
      ...college,
      createdAt: now,
      updatedAt: now
    })));
  }
  if (!fs.existsSync(ordersFile)) writeLocal(ordersFile, []);
  if (!fs.existsSync(usersFile)) writeLocal(usersFile, []);
  if (!fs.existsSync(adminsFile)) {
    const admin = await firstAdmin();
    if (admin) writeLocal(adminsFile, [{ id: 'admin-1', ...admin, createdAt: now }]);
  }
};

const seedMongoCollegesIfEmpty = async () => {
  try {
    if (await CollegeModel.countDocuments() === 0) {
      await CollegeModel.insertMany(INITIAL_COLLEGES);
      console.log('✅ Colleges seeded into MongoDB.');
    }
  } catch (e: any) {
    console.error('Failed to seed colleges in MongoDB:', e?.message || e);
  }
};

// Demo items go into a brand-new database only. Once set up, an empty menu stays empty.
const seedMongoCakesOnce = async () => {
  try {
    if (await SettingsModel.exists({ key: 'SETUP_DONE' })) return;
    const used = (await Promise.all([SettingsModel, OrderModel, AdminModel, CakeModel].map((m) => m.exists({})))).some(Boolean);
    // The unique key lets only one server instance do this
    await SettingsModel.create({ key: 'SETUP_DONE', value: new Date().toISOString() });
    if (used) return;
    try {
      await CakeModel.insertMany(INITIAL_CAKES);
      console.log('✅ Cakes seeded into MongoDB.');
    } catch (e) {
      await SettingsModel.deleteOne({ key: 'SETUP_DONE' });
      throw e;
    }
  } catch (e: any) {
    if (e?.code !== 11000) console.error('Failed to seed cakes in MongoDB:', e?.message || e);
  }
};

const seedDefaultAdmin = async () => {
  try {
    if (await AdminModel.countDocuments() > 0) return;
    const admin = await firstAdmin();
    if (!admin) return console.error(NO_ADMIN);
    await AdminModel.create(admin);
    console.log(`👤 First admin created in MongoDB: ${admin.email}`);
  } catch (e: any) {
    console.error('Failed to seed admin in MongoDB:', e?.message || e);
  }
};

// --- Repository Helpers ---

// Colleges
export const getColleges = async (includeInactive: boolean = false): Promise<CollegeDocument[]> => {
  if (isMongoConnected) {
    const list = await CollegeModel.find(includeInactive ? {} : { isActive: true }).sort({ name: 1 }).lean();
    return list.map(c => withId<CollegeDocument>(c));
  }
  await ensureLocalSeed();
  return readLocal<CollegeDocument>(collegesFile).filter(c => includeInactive || c.isActive !== false);
};

export const createCollegeInDb = async (data: Partial<CollegeDocument>): Promise<CollegeDocument> => {
  const code = (data.code || data.name || `COL-${Date.now()}`).trim().toUpperCase();
  const collegePayload = {
    name: (data.name || '').trim(),
    code,
    location: (data.location || '').trim(),
    pickupPoint: (data.pickupPoint || 'CakeCampus Point').trim(),
    isActive: data.isActive ?? true
  };

  if (isMongoConnected) return withId((await CollegeModel.create(collegePayload)).toObject());

  await ensureLocalSeed();
  const list = readLocal<CollegeDocument>(collegesFile);
  const newCollege: CollegeDocument = {
    ...collegePayload,
    _id: `college-${Date.now()}`,
    id: `college-${Date.now()}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  writeLocal(collegesFile, [...list, newCollege]);
  return newCollege;
};

/** Saves the pickup point on the college with this code, adding the college if it has no record yet. */
export const savePickupPoint = async (college: Omit<CollegeDocument, '_id' | 'id'>): Promise<void> => {
  const { pickupPoint, ...rest } = college;
  if (isMongoConnected) {
    await CollegeModel.findOneAndUpdate({ code: college.code }, { $set: { pickupPoint }, $setOnInsert: rest }, { upsert: true });
    return;
  }
  await ensureLocalSeed();
  const list = readLocal<CollegeDocument>(collegesFile);
  const found = list.find(c => c.code === college.code);
  if (!found) return void await createCollegeInDb(college);
  found.pickupPoint = pickupPoint;
  writeLocal(collegesFile, list);
};

export const deleteCollegeInDb = async (id: string): Promise<boolean> => {
  if (isMongoConnected) {
    return !!(mongoose.isValidObjectId(id)
      ? await CollegeModel.findByIdAndDelete(id)
      : await CollegeModel.findOneAndDelete({ code: id }));
  }
  await ensureLocalSeed();
  const list = readLocal<CollegeDocument>(collegesFile);
  const filtered = list.filter(c => c._id !== id && c.id !== id && c.code !== id);
  writeLocal(collegesFile, filtered);
  return filtered.length !== list.length;
};

// Cakes
export const getCakes = async (includeHidden: boolean = false): Promise<CakeDocument[]> => {
  if (isMongoConnected) {
    const list = await CakeModel.find(includeHidden ? {} : { isAvailable: true }).lean();
    return list.map(c => withId<CakeDocument>(c));
  }
  await ensureLocalSeed();
  return readLocal<CakeDocument>(cakesFile).filter(c => includeHidden || c.isAvailable !== false);
};

export const getCakeById = async (id: string): Promise<CakeDocument | null> => {
  const normId = (id || '').trim().toLowerCase();
  if (isMongoConnected) {
    if (mongoose.isValidObjectId(id)) {
      const found = await CakeModel.findById(id).lean();
      if (found) return withId(found);
    }
    // The client's built-in catalog uses seed slugs, which Mongo doesn't store: resolve those by name
    const name = INITIAL_CAKES.find(c => c.id === normId)?.name ?? id;
    const foundAlt = await CakeModel.findOne({ name: new RegExp(`^${escapeRegex(name)}$`, 'i') }).lean();
    return foundAlt ? withId(foundAlt) : null;
  }
  await ensureLocalSeed();
  const list = readLocal<CakeDocument>(cakesFile);
  return list.find(c => c._id === id || c.id === id)
    || list.find(c => [c._id, c.id, c.name].some(v => v?.toLowerCase() === normId))
    || null;
};

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const createCakeInDb = async (cakeData: Partial<CakeDocument>): Promise<CakeDocument> => {
  if (isMongoConnected) return withId((await CakeModel.create(cakeData)).toObject());

  await ensureLocalSeed();
  const newCake: CakeDocument = {
    ...cakeData,
    _id: `item-${Date.now()}`,
    id: `item-${Date.now()}`,
    name: cakeData.name || 'New Item',
    description: cakeData.description || '',
    images: cakeData.images || ['https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=800&q=80'],
    isAvailable: cakeData.isAvailable ?? true,
    category: cakeData.category || 'General',
    itemType: cakeData.itemType || 'cake',
    weights: cakeData.weights || [{ key: '1kg', price: 650 }],
    flavours: cakeData.flavours || [{ key: 'Original', extra: 0 }],
    toppings: cakeData.toppings || [],
    addOns: cakeData.addOns || [],
    createdAt: new Date().toISOString()
  };
  writeLocal(cakesFile, [newCake, ...readLocal(cakesFile)]);
  return newCake;
};

export const updateCakeInDb = async (id: string, updates: Partial<CakeDocument>): Promise<CakeDocument | null> => {
  if (isMongoConnected) {
    const updated = mongoose.isValidObjectId(id)
      ? await CakeModel.findByIdAndUpdate(id, { $set: updates }, { returnDocument: 'after' }).lean()
      : null;
    return updated ? withId(updated) : null;
  }
  await ensureLocalSeed();
  const list = readLocal<CakeDocument>(cakesFile);
  const idx = list.findIndex(c => c._id === id || c.id === id);
  if (idx === -1) return null;
  list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
  writeLocal(cakesFile, list);
  return list[idx];
};

export const deleteCakeInDb = async (id: string): Promise<boolean> => {
  if (isMongoConnected) return mongoose.isValidObjectId(id) && !!(await CakeModel.findByIdAndDelete(id));

  await ensureLocalSeed();
  const list = readLocal<CakeDocument>(cakesFile);
  const filtered = list.filter(c => c._id !== id && c.id !== id);
  writeLocal(cakesFile, filtered);
  return filtered.length !== list.length;
};

// Photos. Never deleted when a cake drops one: a carted item may still show it.
// ponytail: unused photos pile up (about 0.3 MB each); add a cleanup job if the database gets full
export const saveImage = async (data: Buffer): Promise<string> => {
  const id = crypto.randomBytes(12).toString('hex');
  if (isMongoConnected) {
    await ImageModel.create({ _id: id, data });
  } else {
    fs.mkdirSync(path.join(dataDir, 'images'), { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'images', id), data);
  }
  return `/api/images/${id}`;
};

export const getImage = async (id: string): Promise<Buffer | null> => {
  if (!/^[a-f0-9]{24}$/.test(id)) return null;
  if (isMongoConnected) return (await ImageModel.findById(id))?.data ?? null;
  const file = path.join(dataDir, 'images', id);
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
};

// Admins
export const findAdminByEmail = async (email: string): Promise<AdminDocument | null> => {
  const cleanEmail = email.trim().toLowerCase();
  if (isMongoConnected) {
    const admin = await AdminModel.findOne({ email: cleanEmail }).lean();
    return admin ? withId(admin) : null;
  }
  await ensureLocalSeed();
  return readLocal<AdminDocument>(adminsFile).find(a => a.email.toLowerCase() === cleanEmail) || null;
};

export const getAdminById = async (id: string): Promise<AdminDocument | null> => {
  if (!id) return null; // the seeded admin has no _id, so undefined would match it
  if (isMongoConnected) {
    const admin = mongoose.isValidObjectId(id) ? await AdminModel.findById(id).lean() : null;
    return admin ? withId(admin) : null;
  }
  await ensureLocalSeed();
  return readLocal<AdminDocument>(adminsFile).find(a => a.id === id || a._id === id) || null;
};

export const updateAdminPassword = async (id: string, newPassword: string): Promise<AdminDocument | null> => {
  const passwordHash = await bcrypt.hash(newPassword, 10);
  if (isMongoConnected) {
    const admin = await AdminModel.findByIdAndUpdate(id, { $set: { passwordHash } }, { returnDocument: 'after' }).lean();
    return admin ? withId(admin) : null;
  }
  await ensureLocalSeed();
  const admins = readLocal<AdminDocument>(adminsFile);
  const admin = admins.find(a => a.id === id || a._id === id);
  if (!admin) return null;
  admin.passwordHash = passwordHash;
  writeLocal(adminsFile, admins);
  return admin;
};

// Orders

/** Throws an error with code 11000 when the order ID, or this customer's clientRequestId, is already used. */
export const saveOrder = async (orderData: OrderDocument): Promise<OrderDocument> => {
  if (isMongoConnected) return withId((await OrderModel.create(orderData)).toObject());

  await ensureLocalSeed();
  const orders = readLocal<OrderDocument>(ordersFile);
  if (orders.some(o => o.orderId === orderData.orderId ||
    (orderData.clientRequestId && o.clientRequestId === orderData.clientRequestId && o.userId === orderData.userId))) {
    throw duplicateError('order');
  }
  const newDoc = { ...orderData, _id: orderData._id || `ord-${Date.now()}`, id: orderData.orderId };
  writeLocal(ordersFile, [newDoc, ...orders]);
  return newDoc;
};

export const findOrderByOrderId = async (orderId: string): Promise<OrderDocument | null> => {
  if (isMongoConnected) {
    const found = await OrderModel.findOne({ orderId }).lean();
    return found ? withId(found) : null;
  }
  await ensureLocalSeed();
  return readLocal<OrderDocument>(ordersFile).find(o => o.orderId === orderId) || null;
};

export const findOrderByRequest = async (userId: string, clientRequestId: string): Promise<OrderDocument | null> => {
  if (isMongoConnected) {
    const found = await OrderModel.findOne({ userId, clientRequestId }).lean();
    return found ? withId(found) : null;
  }
  await ensureLocalSeed();
  return readLocal<OrderDocument>(ordersFile).find(o => o.userId === userId && o.clientRequestId === clientRequestId) || null;
};

export const findOrdersForTracking = async (orderId: string, phoneOrEmail: string): Promise<OrderDocument | null> => {
  const id = orderId.trim().toUpperCase();
  const cleanSearch = phoneOrEmail.trim().toLowerCase();
  if (isMongoConnected) {
    const found = await OrderModel.findOne({
      orderId: id,
      $or: [
        { 'customer.phone': cleanSearch },
        { 'customer.email': cleanSearch }
      ]
    }).lean();
    return found ? withId(found) : null;
  }
  await ensureLocalSeed();
  return readLocal<OrderDocument>(ordersFile).find(o =>
    o.orderId === id && (o.customer.phone.toLowerCase() === cleanSearch || o.customer.email.toLowerCase() === cleanSearch)
  ) || null;
};

const newestFirst = (a: OrderDocument, b: OrderDocument) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

/** One page of orders for the admin, newest first, plus how many payments wait for a check (whatever the filters). */
export const getOrdersPage = async (filter: {
  status?: string;
  pickupDate?: string; // YYYY-MM-DD
  search?: string;
  before?: Date; // inclusive, so orders made in the same instant aren't skipped; the page drops repeats
  limit: number;
}): Promise<{ orders: OrderDocument[]; hasMore: boolean; waitingPayments: number }> => {
  const { status, pickupDate, search, before, limit } = filter;
  if (isMongoConnected) {
    const query: any = {};
    if (status) query.status = status;
    if (pickupDate) query.pickupDate = { $gte: new Date(`${pickupDate}T00:00:00.000Z`), $lte: new Date(`${pickupDate}T23:59:59.999Z`) };
    if (before) query.createdAt = { $lte: before };
    if (search) {
      const text = { $regex: escapeRegex(search), $options: 'i' };
      query.$or = ['orderId', 'customer.name', 'customer.rollNumber', 'customer.phone'].map(field => ({ [field]: text }));
    }
    const [list, waitingPayments] = await Promise.all([
      OrderModel.find(query).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean(),
      OrderModel.countDocuments({ status: 'PAYMENT_SUBMITTED' })
    ]);
    return { orders: list.slice(0, limit).map(o => withId<OrderDocument>(o)), hasMore: list.length > limit, waitingPayments };
  }
  await ensureLocalSeed();
  const all = readLocal<OrderDocument>(ordersFile);
  const wanted = search?.toLowerCase();
  const list = all.filter(o =>
    (!status || o.status === status) &&
    (!pickupDate || new Date(o.pickupDate).toISOString().startsWith(pickupDate)) &&
    (!before || new Date(o.createdAt) <= before) &&
    (!wanted || [o.orderId, o.customer.name, o.customer.rollNumber, o.customer.phone].some(v => v?.toLowerCase().includes(wanted)))
  ).sort(newestFirst);
  return {
    orders: list.slice(0, limit),
    hasMore: list.length > limit,
    waitingPayments: all.filter(o => o.status === 'PAYMENT_SUBMITTED').length
  };
};

const isPaidAndUnfinished = (o: OrderDocument) => !['COMPLETED', 'CANCELLED'].includes(o.status) &&
  (o.payment?.verificationStatus === 'VERIFIED' || ['PAID_VERIFIED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.status));

/** Deletes the orders, or deletes nothing and returns the IDs of paid orders that aren't finished. */
export const deleteOrdersInDb = async (orderIds: string[]): Promise<string[]> => {
  const all: OrderDocument[] = isMongoConnected
    ? await OrderModel.find({ orderId: { $in: orderIds } }).lean()
    : readLocal<OrderDocument>(ordersFile);
  const refused = all.filter(o => orderIds.includes(o.orderId) && isPaidAndUnfinished(o)).map(o => o.orderId);
  if (refused.length) return refused;
  // An order can be paid right after the check above, so the delete itself skips paid ones too
  if (isMongoConnected) {
    await OrderModel.deleteMany({
      orderId: { $in: orderIds },
      $or: [
        { status: { $in: ['COMPLETED', 'CANCELLED'] } },
        { status: { $nin: ['PAID_VERIFIED', 'PREPARING', 'READY_FOR_PICKUP'] }, 'payment.verificationStatus': { $ne: 'VERIFIED' } }
      ]
    });
  }
  else writeLocal(ordersFile, all.filter(o => !orderIds.includes(o.orderId)));
  return [];
};

export const updateOrderStatusInDb = async (
  orderId: string, 
  status: OrderStatus | undefined, // undefined keeps the current status
  paymentUpdates?: Partial<OrderDocument['payment']>,
  notionUpdates?: { pageId?: string; pageUrl?: string },
  onlyFrom?: OrderStatus[] // change nothing and return null unless the order has one of these statuses
): Promise<OrderDocument | null> => {
  const payment = Object.entries(paymentUpdates || {}).filter(([, value]) => value !== undefined);
  if (isMongoConnected) {
    const updatePayload: any = { updatedAt: new Date() };
    if (status) updatePayload.status = status;
    for (const [key, value] of payment) updatePayload[`payment.${key}`] = value;
    if (notionUpdates?.pageId) updatePayload['notion.pageId'] = notionUpdates.pageId;
    if (notionUpdates?.pageUrl) updatePayload['notion.pageUrl'] = notionUpdates.pageUrl;

    const updated = await OrderModel.findOneAndUpdate(
      onlyFrom ? { orderId, status: { $in: onlyFrom } } : { orderId },
      { $set: updatePayload },
      { returnDocument: 'after' }
    ).lean();
    return updated ? withId(updated) : null;
  }

  await ensureLocalSeed();
  const orders = readLocal<OrderDocument>(ordersFile);
  const order = orders.find(o => o.orderId === orderId);
  if (!order || (onlyFrom && !onlyFrom.includes(order.status))) return null;
  if (status) order.status = status;
  order.updatedAt = new Date().toISOString();
  Object.assign(order.payment, Object.fromEntries(payment));
  if (notionUpdates?.pageId) order.notion = { ...order.notion, pageId: notionUpdates.pageId, pageUrl: notionUpdates.pageUrl };
  writeLocal(ordersFile, orders);
  return order;
};

/** Saves the Razorpay order only if the order still has the one it had before (`instead`), so two requests can't each keep their own. */
export const saveRazorpayOrderId = async (orderId: string, razorpayOrderId: string, test: boolean, instead?: string): Promise<void> => {
  if (isMongoConnected) {
    await OrderModel.updateOne({ orderId, 'payment.razorpayOrderId': instead ?? null }, { $set: { 'payment.razorpayOrderId': razorpayOrderId, 'payment.test': test } });
    return;
  }
  const orders = readLocal<OrderDocument>(ordersFile);
  const order = orders.find(o => o.orderId === orderId);
  if (!order || order.payment.razorpayOrderId !== instead) return;
  Object.assign(order.payment, { razorpayOrderId, test });
  writeLocal(ordersFile, orders);
};

type OrderFlag = 'emailSentToCustomer' | 'emailSentToAdmin' | 'whatsappSent' | 'refundNoticeSent';

/** Sets a one-time flag on an order. True only for the one caller that changed it, so a message goes out once. */
export const flagOrder = async (orderId: string, flag: OrderFlag, value = true): Promise<boolean> => {
  if (isMongoConnected) {
    return !!(await OrderModel.findOneAndUpdate({ orderId, [flag]: { $ne: value } }, { $set: { [flag]: value } }).lean());
  }
  const orders = readLocal<OrderDocument>(ordersFile);
  const order = orders.find(o => o.orderId === orderId);
  if (!order || Boolean(order[flag]) === value) return false;
  order[flag] = value;
  writeLocal(ordersFile, orders);
  return true;
};

// --- Customer User Helpers ---

export const findUserByEmail = async (email: string): Promise<CustomerUserDocument | null> => {
  const cleanEmail = email.trim().toLowerCase();
  if (isMongoConnected) {
    const user = await UserModel.findOne({ email: cleanEmail }).lean();
    return user ? withId(user) : null;
  }
  await ensureLocalSeed();
  return readLocal<CustomerUserDocument>(usersFile).find(u => u.email.toLowerCase() === cleanEmail) || null;
};

export const findUserById = async (id: string): Promise<CustomerUserDocument | null> => {
  if (isMongoConnected) {
    const user = mongoose.isValidObjectId(id) ? await UserModel.findById(id).lean() : null;
    return user ? withId(user) : null;
  }
  await ensureLocalSeed();
  return readLocal<CustomerUserDocument>(usersFile).find(u => u.id === id || u._id === id) || null;
};

/** Throws an error with code 11000 when the email already has an account. */
export const createCustomerUser = async (data: {
  name: string;
  email: string;
  password?: string;
  phone?: string;
  rollNumber?: string;
  college?: string;
  avatarUrl?: string;
  googleId?: string;
  emailConfirmed?: boolean;
}): Promise<CustomerUserDocument> => {
  const { password, ...rest } = data;
  const user = {
    ...rest,
    name: data.name.trim(),
    email: data.email.trim().toLowerCase(),
    passwordHash: password?.trim() ? await bcrypt.hash(password.trim(), 10) : '',
    phone: data.phone?.trim() || '',
    rollNumber: data.rollNumber?.trim() || '',
    college: data.college?.trim() || '',
    avatarUrl: data.avatarUrl || '',
    role: 'customer' as const
  };
  if (isMongoConnected) return withId((await UserModel.create(user)).toObject());

  await ensureLocalSeed();
  const users = readLocal<CustomerUserDocument>(usersFile);
  if (users.some(u => u.email.toLowerCase() === user.email)) throw duplicateError('email');
  const id = `usr-${crypto.randomUUID()}`;
  const newUser: CustomerUserDocument = { ...user, id, _id: id, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  writeLocal(usersFile, [...users, newUser]);
  return newUser;
};

/** Finds or creates the account for an email that Google has just confirmed. */
export const createOrUpdateGoogleUser = async (data: {
  name: string;
  email: string;
  googleId?: string;
  avatarUrl?: string;
  password?: string;
  phone?: string;
  rollNumber?: string;
}): Promise<CustomerUserDocument> => {
  const existing = await findUserByEmail(data.email);
  if (!existing) {
    try {
      return await createCustomerUser({ ...data, emailConfirmed: true });
    } catch (e: any) {
      // Two sign-in requests raced to create the same user: the other one won, so update that record
      if (e?.code === 11000) return createOrUpdateGoogleUser(data);
      throw e;
    }
  }
  const updates: Partial<CustomerUserDocument> = { emailConfirmed: true };
  if (data.googleId) updates.googleId = data.googleId;
  if (data.avatarUrl) updates.avatarUrl = data.avatarUrl;
  // The saved name is the customer's own choice. "Student" is only our stand-in for a missing one.
  if (!existing.name || existing.name === 'Student') updates.name = data.name;
  // First time the email is confirmed: only the person Google confirmed keeps access
  if (!existing.emailConfirmed && existing.passwordHash) {
    updates.passwordHash = '';
    updates.sessionVersion = (existing.sessionVersion || 0) + 1;
    // Whoever set the password may have typed these too, and the shop calls this number
    updates.phone = '';
    updates.rollNumber = '';
  }
  // Changed meanwhile, e.g. a new password at the same moment: look at the account again
  return await updateUserProfile(String(existing.id || existing._id), updates, existing.sessionVersion || 0) || createOrUpdateGoogleUser(data);
};

export const updateUserProfile = async (
  userId: string, 
  updates: Partial<CustomerUserDocument>,
  onlyVersion?: number // change nothing and return null unless the account still has this sessionVersion
): Promise<CustomerUserDocument | null> => {
  if (isMongoConnected) {
    const updated = await UserModel.findOneAndUpdate(
      { _id: userId, ...(onlyVersion !== undefined && { sessionVersion: onlyVersion || { $in: [0, null] } }) }, // null: never set
      { $set: updates },
      { returnDocument: 'after' }
    ).lean();
    return updated ? withId(updated) : null;
  }
  await ensureLocalSeed();
  const users = readLocal<CustomerUserDocument>(usersFile);
  const idx = users.findIndex(u => u.id === userId || u._id === userId);
  if (idx === -1 || (onlyVersion !== undefined && (users[idx].sessionVersion || 0) !== onlyVersion)) return null;
  users[idx] = { ...users[idx], ...updates, updatedAt: new Date().toISOString() };
  writeLocal(usersFile, users);
  return users[idx];
};

// Matches on account id, never phone: anyone can register with someone else's number. Orders without an
// account are matched by email, so pass the email only when it is confirmed to belong to this customer.
export const getOrdersForCustomer = async (confirmedEmail: string, userId?: string): Promise<OrderDocument[]> => {
  const email = confirmedEmail.trim().toLowerCase();
  if (isMongoConnected) {
    const any: any[] = [];
    if (email) any.push({ 'customer.email': email, userId: null }); // null also matches a missing userId
    if (userId) any.push({ userId });
    if (!any.length) return [];
    const list = await OrderModel.find({ $or: any }).sort({ createdAt: -1 }).lean();
    return list.map(o => withId<OrderDocument>(o));
  }
  await ensureLocalSeed();
  return readLocal<OrderDocument>(ordersFile).filter(o =>
    (email && !o.userId && o.customer.email.toLowerCase() === email) ||
    (userId && o.userId === userId)
  ).sort(newestFirst);
};
