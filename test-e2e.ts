import { normalizeApiBase, orderDeadline } from './src/config';
import { DateTime } from 'luxon';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { startRazorpay } from './test-razorpay';

// Use a throwaway store so tests never touch real data; must be set before the models load
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cakecampus-test-'));
// Every setting is fixed here, so a developer's own .env (real database, real email) can't be used by mistake.
// TEST_MONGODB_URI runs the same checks against an empty throwaway MongoDB instead of the local files.
const PORT = Number(process.env.TEST_PORT || 4109); // the two after it are used as well
const FIRST_PASSWORD = 'First-Test-Password1';
Object.assign(process.env, {
  ADMIN_DEFAULT_PASSWORD: FIRST_PASSWORD, JWT_SECRET: 'test-secret', MONGODB_URI: process.env.TEST_MONGODB_URI || '', VERCEL: '',
  PORT: String(PORT), OWNER_EMAIL: 'owner@test.example', RESEND_API_KEY: 'test',
  GOOGLE_SHEETS_WEBHOOK_URL: 'https://sheet.test/hook', NOTION_TOKEN: '', NOTION_API_KEY: '', NOTION_DATABASE_ID: '', NODE_ENV: 'test',
  FIREBASE_PROJECT_ID: 'proj',
 RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 'x', RAZORPAY_WEBHOOK_SECRET: 'hook-secret', RAZORPAY_TEST_API_URL: `http://127.0.0.1:${PORT + 1}`, WHATSAPP_TOKEN: 'x', WHATSAPP_PHONE_NUMBER_ID: '1', ADMIN_WHATSAPP_NUMBER: '919000000000' });
const { checkPickupCutoff, paymentClosedReason, validateAndCalculateOrder } = await import('./src/server/pricingAndCutoff');
const {
  getCakes, saveOrder, findOrdersForTracking, updateOrderStatusInDb, findAdminByEmail, getAdminById, updateAdminPassword,
  createCakeInDb, updateCakeInDb, deleteCakeInDb, createCustomerUser, createOrUpdateGoogleUser,
  getOrdersForCustomer, getColleges, createCollegeInDb, deleteCollegeInDb, updateUserProfile, saveImage, getImage,
  findOrderByOrderId, countHit
} = await import('./src/server/models');
const { validateImageData, validateName, validatePhone, validateCakeMessage, validateEmail, nameFromGoogle } = await import('./src/server/validation');
const { verifyFirebaseIdToken } = await import('./src/server/firebaseAuth');
const { razorpay, createRazorpayOrder, razorpayCheckout, confirmRazorpayOrder } = await import('./src/server/razorpay');
const { sendOrderConfirmedWhatsApp } = await import('./src/server/whatsappService');

const IST_ZONE = 'Asia/Kolkata';
const JWT_SECRET = process.env.JWT_SECRET!;

// Nothing may leave this computer: calls to other services are recorded and answered here
const sentOut: { url: string; body: any }[] = [];
let isMailDown = false;
const networkFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init?: any) => {
  if (String(url?.url || url).startsWith('http://127.0.0.1')) return networkFetch(url, init);
  if (isMailDown && String(url?.url || url).includes('resend')) return new Response('{"message":"down"}', { status: 500 });
  sentOut.push({ url: String(url?.url || url), body: init?.body ? JSON.parse(init.body) : null });
  return Response.json({ id: 'fake' });
}) as typeof fetch;
const fake = await startRazorpay(PORT + 1);
const BASE = `http://127.0.0.1:${PORT}`;
await import('./server');
for (let i = 0; i < 100 && !await fetch(`${BASE}/api/health`).then(r => r.ok, () => false); i++) await new Promise(r => setTimeout(r, 100));

async function runTests() {
  console.log('🧪 Starting CakeCampus E2E Automated Tests (V2)...\n');
  let passed = 0;
  let total = 0;

  function assert(condition: boolean, testName: string) {
    total++;
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName}`);
      process.exitCode = 1;
    }
  }

  // --- 1. Test Cutoff Logic & Mandatory Date ---
  console.log('--- 1. Testing Pre-Order Cutoff Rules (Previous Day 6:00 PM IST) ---');
  const nowIST = DateTime.now().setZone(IST_ZONE);

  // Missing / empty date
  const emptyDateCutoff = checkPickupCutoff('');
  assert(emptyDateCutoff.isValid === false, `Empty date rejected: "${emptyDateCutoff.reason}"`);

  // Far future date (+5 days) should ALWAYS be valid
  const futureDate = nowIST.plus({ days: 5 }).toFormat('yyyy-MM-dd');
  const futureCutoff = checkPickupCutoff(futureDate);
  assert(futureCutoff.isValid === true, `Future date (${futureDate}) is valid for pre-order`);

  // Yesterday date should be rejected with exact required message
  const pastDate = nowIST.minus({ days: 1 }).toFormat('yyyy-MM-dd');
  const pastCutoff = checkPickupCutoff(pastDate);
  assert(
    pastCutoff.isValid === false && pastCutoff.reason === 'Orders for this date close at 6:00 PM the previous day.',
    `Past date rejected with exact message: "${pastCutoff.reason}"`
  );

  // Same-day date (today) rejected
  const todayDate = nowIST.toFormat('yyyy-MM-dd');
  const todayCutoff = checkPickupCutoff(todayDate);
  assert(todayCutoff.isValid === false, `Same-day pickup (${todayDate}) is rejected`);

  // --- 2. Test Cake Catalog & Option Lookup ---
  console.log('\n--- 2. Testing Database Models & Cake Catalog ---');
  const cakes = await getCakes();
  assert(cakes.length > 0, `Catalog contains ${cakes.length} cakes`);

  const firstCake = cakes[0];
  assert(!!firstCake.weights && firstCake.weights.length > 0, `First cake has valid weight tiers`);
  assert(!!firstCake.flavours && firstCake.flavours.length > 0, `First cake has valid flavour options`);

  // --- 3. Test Pricing Validation & 3-Line-Item Limit ---
  console.log('\n--- 3. Testing Pricing Recalculation & Business Rules ---');
  
  const validCalculation = await validateAndCalculateOrder([
    {
      cakeId: String(firstCake._id || firstCake.id),
      weightKey: firstCake.weights[0].key,
      flavourKey: firstCake.flavours[0].key,
      toppingKeys: firstCake.toppings.length > 0 ? [firstCake.toppings[0].key] : [],
      addOnKeys: firstCake.addOns.length > 0 ? [firstCake.addOns[0].key] : [],
      qty: 2
    }
  ]);

  const expectedWeightPrice = firstCake.weights[0].price;
  const expectedFlavourExtra = firstCake.flavours[0].extra;
  const expectedToppingsExtra = firstCake.toppings.length > 0 ? firstCake.toppings[0].extra : 0;
  const expectedAddOnsExtra = firstCake.addOns.length > 0 ? firstCake.addOns[0].extra : 0;
  const expectedUnit = expectedWeightPrice + expectedFlavourExtra + expectedToppingsExtra + expectedAddOnsExtra;
  const expectedLine = expectedUnit * 2;
  const expectedTotal = expectedLine + 50; // Configurable delivery charge defaults to ₹50

  assert(validCalculation.items[0].unitPrice === expectedUnit, `Unit price calculated correctly: ₹${validCalculation.items[0].unitPrice}`);
  assert(validCalculation.itemsTotal === expectedLine, `Items total calculated correctly: ₹${validCalculation.itemsTotal}`);
  assert(validCalculation.deliveryCharge === 50, `Delivery charge defaults to ₹50`);
  assert(validCalculation.totalAmount === expectedTotal, `Total amount calculated correctly: ₹${validCalculation.totalAmount}`);

  // Integer paise verification
  const paiseAmount = Math.round(validCalculation.totalAmount * 100);
  assert(Number.isInteger(paiseAmount) && paiseAmount === expectedTotal * 100, `Total amount represented in paise: ${paiseAmount} paise`);

  // Max 3 distinct line items
  let limitRejected = false;
  try {
    await validateAndCalculateOrder([
      { cakeId: String(firstCake._id || firstCake.id), weightKey: firstCake.weights[0].key, flavourKey: firstCake.flavours[0].key, qty: 1 },
      { cakeId: String(firstCake._id || firstCake.id), weightKey: firstCake.weights[0].key, flavourKey: firstCake.flavours[0].key, qty: 1 },
      { cakeId: String(firstCake._id || firstCake.id), weightKey: firstCake.weights[0].key, flavourKey: firstCake.flavours[0].key, qty: 1 },
      { cakeId: String(firstCake._id || firstCake.id), weightKey: firstCake.weights[0].key, flavourKey: firstCake.flavours[0].key, qty: 1 }
    ]);
  } catch (err: any) {
    if (err.message.includes('limit') || err.message.includes('maximum 3')) {
      limitRejected = true;
    }
  }
  assert(limitRejected, `Rejected cart with > 3 distinct line items`);

  // --- 4. Test Admin Authentication & JWT Verification ---
  console.log('\n--- 4. Testing Admin Authentication System (Bcrypt + JWT) ---');
  const admin = await findAdminByEmail('admin@cakecampus.edu');
  assert(admin !== null, `Default admin found in database (admin@cakecampus.edu)`);

  const passwordMatches = await bcrypt.compare(FIRST_PASSWORD, admin!.passwordHash);
  assert(passwordMatches === true, `First admin has the password from ADMIN_DEFAULT_PASSWORD`);

  const wrongPasswordMatches = await bcrypt.compare('WrongPassword', admin!.passwordHash);
  assert(wrongPasswordMatches === false, `Bcrypt rejects incorrect password`);

  const token = jwt.sign({ adminId: admin!.id || admin!._id, email: admin!.email }, JWT_SECRET, { expiresIn: '1h' });
  const decoded: any = jwt.verify(token, JWT_SECRET);
  assert(decoded.email === 'admin@cakecampus.edu', `JWT session token generated and decoded successfully`);

  await updateAdminPassword(String(admin!.id || admin!._id), 'NewSecret#2026');
  const changedAdmin = await findAdminByEmail('admin@cakecampus.edu');
  assert(await bcrypt.compare('NewSecret#2026', changedAdmin!.passwordHash), `Admin password change is saved`);
  assert(!await bcrypt.compare(FIRST_PASSWORD, changedAdmin!.passwordHash), `Old admin password stops working`);

  // --- 5. Test Order Lifecycle & Status Transitions ---
  console.log('\n--- 5. Testing Order Lifecycle & Status ---');
  const testOrderId = `CC-${Math.floor(100000 + Math.random() * 900000)}`;
  const orderDoc = {
    orderId: testOrderId,
    customer: {
      name: 'Rohan Sharma',
      phone: '9876543210',
      email: 'rohan.sharma@college.edu',
      rollNumber: '22CS104'
    },
    cakeMessage: 'Happy Birthday Rohan!',
    pickupDate: new Date(`${futureDate}T00:00:00.000Z`),
    pickupPoint: 'CakeCampus Point',
    items: validCalculation.items,
    itemsTotal: validCalculation.itemsTotal,
    deliveryCharge: 50,
    totalAmount: validCalculation.totalAmount,
    status: 'PAYMENT_PENDING' as const,
    payment: {
      method: 'UPI_QR' as const,
      upiId: 'cakecampus@okhdfcbank',
      verificationStatus: 'PENDING' as const
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const saved = await saveOrder(orderDoc);
  assert(saved.orderId === testOrderId, `Order saved with ID ${saved.orderId}`);

  const tracked = await findOrdersForTracking(testOrderId, '9876543210');
  assert(tracked !== null && tracked.orderId === testOrderId, `Order found via tracking by Phone`);

  const submittedOrder = await updateOrderStatusInDb(testOrderId, 'PAYMENT_SUBMITTED', {
    utr: '123456789012',
    submittedAt: new Date().toISOString(),
    verificationStatus: 'SUBMITTED'
  });
  assert(submittedOrder?.status === 'PAYMENT_SUBMITTED', `Status updated to PAYMENT_SUBMITTED`);

  const preparingOrder = await updateOrderStatusInDb(testOrderId, 'PREPARING');
  assert(preparingOrder?.status === 'PREPARING', `Status updated to PREPARING`);

  const readyOrder = await updateOrderStatusInDb(testOrderId, 'READY_FOR_PICKUP');
  assert(readyOrder?.status === 'READY_FOR_PICKUP', `Status updated to READY_FOR_PICKUP`);

  // --- 6. Test Admin Full Catalog CRUD & Deletion ---
  console.log('\n--- 6. Testing Admin Full Catalog CRUD & Live Edit Capabilities ---');
  const tempCake = await createCakeInDb({
    name: 'Test Pistachio Crunch',
    description: 'Temporary test item for verification',
    category: 'Nutty',
    itemType: 'biscuit',
    weights: [{ key: '250g Pack', price: 200 }, { key: '500g Pack', price: 380 }],
    flavours: [{ key: 'Original', extra: 0 }],
    toppings: [{ key: 'Pistachio Crumbs', extra: 15 }],
    addOns: [{ key: 'Gift Box', extra: 30 }],
    images: ['https://images.unsplash.com/photo-1558961363-fa8fdf82db35?auto=format&fit=crop&w=800&q=80']
  });
  assert(tempCake.name === 'Test Pistachio Crunch', `Created test item successfully`);

  const updatedTemp = await updateCakeInDb(tempCake.id || tempCake._id!, {
    name: 'Royal Pistachio Crunch Luxe',
    description: 'Updated description for live verification',
    weights: [{ key: '250g Pack', price: 220 }, { key: '500g Pack', price: 400 }]
  });
  assert(updatedTemp?.name === 'Royal Pistachio Crunch Luxe', `Updated test item`);

  const orderTemp = (weightKey: string) => validateAndCalculateOrder([
    { cakeId: tempCake.id!, weightKey, flavourKey: 'Original', qty: 1 }
  ]).then(() => true, () => false);
  assert(await orderTemp('250g Pack'), `Available item can be ordered`);
  assert(!(await orderTemp('99kg')), `Unknown weight is rejected instead of silently swapped`);
  await updateCakeInDb(tempCake.id!, { isAvailable: false });
  assert(!(await orderTemp('250g Pack')), `Hidden item cannot be ordered`);
  assert(await deleteCakeInDb(tempCake.id!), `Deleted test item`);
  assert(!(await deleteCakeInDb(tempCake.id!)), `Deleting a missing item reports failure`);

  const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString();
  const closed = (status: any, offset: number) => paymentClosedReason({ ...orderDoc, status, pickupDate: day(offset) });
  assert(closed('PAYMENT_PENDING', 3) === null, `Unpaid order can be paid before the cutoff`);
  assert(!!closed('PAYMENT_PENDING', -1), `Unpaid order closes after the cutoff`);
  assert([closed('PAYMENT_REJECTED', 3), closed('PAYMENT_SUBMITTED', 3)].every(text => /don’t pay again.*contact us/i.test(text || '')), `Old orders with UPI details are told to contact us, not to pay again`);
  assert(!!closed('PAID_VERIFIED', 3), `Paid order takes no further payment`);

  // --- 7. Test Customer Authentication & Google Flow with Saved Password ---
  console.log('\n--- 7. Testing Customer Auth (Google Flow, Password Save & Order History) ---');
  const testCustomer = await createCustomerUser({
    name: 'Charan Veesam',
    email: `charan.test.${Date.now()}@college.edu`,
    password: 'StudentPassword@123',
    phone: '9848034567',
    rollNumber: '21VV1A0589'
  });
  assert(testCustomer.name === 'Charan Veesam', `Created customer user account`);
  assert(!!testCustomer.passwordHash && testCustomer.passwordHash.length > 0, `Password was hashed securely with bcrypt`);

  const customerPassMatch = await bcrypt.compare('StudentPassword@123', testCustomer.passwordHash!);
  assert(customerPassMatch === true, `Customer bcrypt hash verifies correct password`);

  const customerWrongPass = await bcrypt.compare('WrongPassword', testCustomer.passwordHash!);
  assert(customerWrongPass === false, `Customer bcrypt rejects incorrect password`);

  // Google User with Saved Password
  const googleUser = await createOrUpdateGoogleUser({
    name: 'Ananya Sharma',
    email: `ananya.google.${Date.now()}@college.edu`,
    googleId: 'google_oauth_12345',
    password: 'AnanyaSecurePassword!456',
    rollNumber: '22CS104',
    phone: '9876501234'
  });
  assert(googleUser.googleId === 'google_oauth_12345', `Google user created with Google ID`);
  assert(!!googleUser.passwordHash, `Google user set and saved password for future direct login`);

  const googlePassMatch = await bcrypt.compare('AnanyaSecurePassword!456', googleUser.passwordHash!);
  assert(googlePassMatch === true, `Google user's saved password verified successfully`);

  const customerOrdersList = await getOrdersForCustomer(orderDoc.customer.email);
  assert(customerOrdersList.length > 0, `Retrieved customer order history successfully (${customerOrdersList.length} orders)`);

  assert(await getAdminById(undefined as any) === null, `Missing admin id never matches the seeded admin`);

  const owned = await saveOrder({ ...orderDoc, orderId: 'CC-000001', userId: testCustomer.id });
  const mine = await getOrdersForCustomer(testCustomer.email, testCustomer.id);
  assert(mine.length === 1 && mine[0].orderId === owned.orderId, `Orders are matched by account`);

  // Firebase token verification, using a local key in place of Google's
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const loadCerts = async () => ({ k1: publicKey.export({ type: 'spki', format: 'pem' }) as string });
  const idToken = (claims = {}, key = privateKey) => jwt.sign(
    { email: 'a@college.edu', email_verified: true, sub: 'uid1', aud: 'proj', iss: 'https://securetoken.google.com/proj', ...claims },
    key, { algorithm: 'RS256', keyid: 'k1', expiresIn: '1h' }
  );
  const accepts = (token: string) => verifyFirebaseIdToken(token, 'proj', loadCerts).then(() => true, () => false);
  assert(await accepts(idToken()), `Valid Google token accepted`);
  assert(!(await accepts(idToken({ aud: 'other' }))), `Google token for another project rejected`);
  assert(!(await accepts(idToken({ email_verified: false }))), `Google token with unverified email rejected`);
  assert(!(await accepts(idToken({}, generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey))), `Forged Google token rejected`);
  assert(!(await accepts('')), `Missing Google token rejected`);

  // --- 8. Test Campus / College Directory CRUD & Selection ---
  console.log('\n--- 8. Testing Campus / College Directory CRUD & Student Selection ---');
  const collegesList = await getColleges();
  assert(collegesList.length >= 5, `Initial colleges list loaded successfully (${collegesList.length} colleges)`);

  const createdCollege = await createCollegeInDb({
    name: 'IIIT Hyderabad',
    code: 'IIITH',
    location: 'Gachibowli, Hyderabad',
    pickupPoint: 'Vindhya Canteen Counter'
  });
  assert(createdCollege.name === 'IIIT Hyderabad', `Created new college "${createdCollege.name}"`);
  assert(createdCollege.code === 'IIITH', `College code formatted correctly: ${createdCollege.code}`);

  const updatedUserWithCollege = await updateUserProfile(testCustomer.id || testCustomer._id!, {
    college: 'IIIT Hyderabad'
  });
  assert(updatedUserWithCollege?.college === 'IIIT Hyderabad', `Selected college linked to student profile: "${updatedUserWithCollege?.college}"`);

  const deleteSuccess = await deleteCollegeInDb(createdCollege.id || createdCollege._id!);
  assert(deleteSuccess === true, `Deleted test college successfully`);

  const collegesAfterDelete = await getColleges();
  assert(!collegesAfterDelete.some(c => c.id === createdCollege.id || c._id === createdCollege._id), `College removed from active list`);

  // --- 9. Test Frontend API Base Normalization ---
  console.log('\n--- 9. Testing Frontend API Base URL Normalization ---');
  assert(
    normalizeApiBase('https://cakecampus-backend.onrender.com/api', false) === 'https://cakecampus-backend.onrender.com',
    'Strips trailing /api from deployed backend URL'
  );
  assert(
    normalizeApiBase('https://cakecampus-backend.onrender.com/api/', false) === 'https://cakecampus-backend.onrender.com',
    'Strips trailing /api/ with slash from deployed backend URL'
  );
  assert(
    normalizeApiBase('https://cakecampus-backend.onrender.com/', false) === 'https://cakecampus-backend.onrender.com',
    'Strips trailing slash from deployed backend URL'
  );
  assert(
    normalizeApiBase('https://cakecampus-backend.onrender.com', false) === 'https://cakecampus-backend.onrender.com',
    'Preserves exact deployed backend URL'
  );
  assert(
    normalizeApiBase('', false) === '',
    'Defaults to relative URL in production when VITE_API_URL is unset'
  );
  assert(
    normalizeApiBase(undefined, false) === '',
    'Defaults to relative URL in production when VITE_API_URL is undefined'
  );
  assert(
    normalizeApiBase('', true) === 'http://localhost:4000',
    'Defaults to localhost:4000 in dev mode when VITE_API_URL is unset'
  );

  const at = (hour: number) => orderDeadline(DateTime.fromISO(`2026-12-26T${hour}:00`, { zone: IST_ZONE }));
  assert(at(17).earliestPickup === '2026-12-27' && at(18).earliestPickup === '2026-12-28' && at(18).text.endsWith('Monday'), 'Deadline wording follows the 6 PM cutoff');
  assert(at(17).timeLeft === '1h' && at(17).pickupDay === 'tomorrow' && at(18).timeLeft === '24h' && at(18).pickupDay === 'Monday', 'Countdown runs to the next 6 PM cutoff');

  // --- 10. Test Cake Photo Storage ---
  console.log('\n--- 10. Testing Cake Photo Storage ---');
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const asDataUrl = (mime: string, data: Buffer) => `data:${mime};base64,${data.toString('base64')}`;
  const rejects = (raw: string) => !validateImageData(raw).valid;
  const validPhoto = validateImageData(asDataUrl('image/jpeg', jpeg));
  const photoUrl = await saveImage(validPhoto.valid ? validPhoto.value : Buffer.alloc(0));
  const storedPhoto = await getImage(photoUrl.split('/').pop()!);
  assert(!!storedPhoto && Buffer.from(storedPhoto).equals(jpeg), 'Saved photo reads back unchanged');
  assert(rejects(asDataUrl('image/png', Buffer.from('<svg onload=alert(1)>'))), 'Rejects a file that only claims to be an image');
  assert(rejects(asDataUrl('image/jpeg', Buffer.concat([jpeg, Buffer.alloc(3 * 1024 * 1024)]))), 'Rejects a photo over 3 MB');

  // --- 11. Test Razorpay Confirmation & WhatsApp (both services faked) ---
  console.log('\n--- 11. Testing Razorpay Confirmation & WhatsApp ---');
  const payId = 'CC-000002';
  await saveOrder({ ...orderDoc, orderId: payId });
  const remote: any = { status: 'attempted', currency: 'INR', receipt: payId, amount_paid: 0 };
  let created = 0;
  const realOrders = { ...razorpay!.orders };
  Object.assign(razorpay!.orders, {
    create: async (o: any) => { created++; remote.amount = o.amount; return { id: 'order_1' }; },
    fetch: async () => remote,
    fetchPayments: async () => ({ items: [{ id: 'pay_0', status: 'failed' }, { id: 'pay_1', status: 'captured', acquirer_data: { rrn: '512345678901' } }] })
  });
  const read = async (id: string) => (await findOrdersForTracking(id, '9876543210'))!;

  await razorpayCheckout(await read(payId));
  const checkout = await razorpayCheckout(await read(payId));
  assert(created === 1 && checkout?.orderId === 'order_1' && remote.amount === paiseAmount, 'One Razorpay order per order, in paise');
  assert(await confirmRazorpayOrder('order_1') === null && (await read(payId)).status === 'PAYMENT_PENDING', 'Unpaid order is not confirmed');

  Object.assign(remote, { status: 'paid', amount_paid: paiseAmount - 100 });
  assert(await confirmRazorpayOrder('order_1') === null, 'Underpaid order is not confirmed');

  remote.amount_paid = paiseAmount;
  const both = await Promise.all([confirmRazorpayOrder('order_1'), confirmRazorpayOrder('order_1')]);
  const paidOrder = both.find(Boolean)!;
  assert(both.filter(Boolean).length === 1, 'Webhook and browser together confirm once');
  assert(paidOrder.status === 'PAID_VERIFIED' && paidOrder.payment.utr === '512345678901' && paidOrder.payment.verificationStatus === 'VERIFIED', 'Paid order is confirmed with its bank reference');

  await saveOrder({ ...orderDoc, orderId: 'CC-000003', status: 'CANCELLED' });
  remote.receipt = 'CC-000003';
  const late = await confirmRazorpayOrder('order_1');
  const cancelled = await read('CC-000003');
  assert(late === null && cancelled.status === 'CANCELLED' && cancelled.payment.razorpayPaymentId === 'pay_1', 'Late payment on a cancelled order is recorded, not reopened');

  Object.assign(razorpay!.orders, realOrders);

  const realFetch = globalThis.fetch;
  const sent: any[] = [];
  globalThis.fetch = (async (_url: any, init: any) => { sent.push(JSON.parse(init.body)); return new Response('{}'); }) as typeof fetch;
  await sendOrderConfirmedWhatsApp({ ...paidOrder, cakeMessage: 'Happy\n\tBirthday' });
  globalThis.fetch = async () => { throw new Error('offline'); };
  await sendOrderConfirmedWhatsApp(paidOrder); // must not throw
  globalThis.fetch = realFetch;
  assert(sent.map(m => m.to).join() === '919876543210,919000000000', 'WhatsApp goes to the customer and the admin');
  assert(JSON.stringify(sent[1]).includes('Happy Birthday'), 'Line breaks are removed from WhatsApp values');

  // --- 12. Test Input Rules ---
  console.log('\n--- 12. Testing Names, Phones, Messages & References ---');
  const value = (r: { valid: boolean }) => r.valid ? (r as any).value : null;
  assert(nameFromGoogle('21BQ1A0501 RAVI KUMAR') === 'RAVI KUMAR' && nameFromGoogle('Ravi123') === 'Ravi', 'Google name with a roll number keeps the name');
  assert(nameFromGoogle('Ravi (CSE)') === 'Ravi CSE' && nameFromGoogle('1234') === 'Student', 'Google name with brackets keeps the words');
  assert(value(validateName('Neil D’Souza')) === 'Neil D’Souza' && value(validateName('క్\u200Cష')) === 'క్\u200Cష', 'Curly apostrophes and Telugu joiners are kept');
  assert(!validateName('<b>Ravi</b>').valid && !validateName("-'.").valid, 'Names still refuse markup and bare punctuation');
  assert(['+91 98765 43210', '09876543210', '919876543210', '98765-43210'].every(p => value(validatePhone(p)) === '9876543210'), 'Phone numbers lose +91 or 0, not their last digit');
  assert(!validatePhone('1234567890').valid && !validatePhone('98765432101').valid, 'Numbers that are not Indian mobiles are refused');
  assert(value(validateCakeMessage('I <3 you 👨‍👩‍👧')) === 'I <3 you 👨‍👩‍👧' && validateCakeMessage('👨‍👩‍👧'.repeat(45)).valid && !validateCakeMessage('a'.repeat(46)).valid, 'Cake messages keep <3 and joined emoji, up to 45 characters');
  assert(!validateEmail('a@<a href=x>.com').valid && !validateEmail('x"y@a.com').valid && validateEmail("o'brien@college.edu").valid, 'Emails cannot carry markup');

  // --- 13. Test the API over HTTP ---
  console.log('\n--- 13. Testing the API: accounts, orders, payments, admin ---');
  const api = async (method: string, url: string, body?: unknown, token?: string) => {
    const r = await fetch(BASE + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { ...(await r.json().catch(() => ({}))), http: r.status } as any; // the answer's own `status` is the order's
  };
  const mails = (to: string) => sentOut.filter(m => m.url.includes('resend') && m.body.to === to);
  const mark = `${Date.now()}`;
  const register = (email: string, password = 'long-enough') => api('POST', '/api/auth/register', { name: 'Ravi Kumar', email, password });

  // Accounts
  const ravi = `ravi.${mark}@college.edu`;
  assert((await register(ravi, 'short77')).http === 400, 'New passwords need 8 characters');
  const first = await register(ravi);
  assert(first.http === 201 && first.user.hasPassword === true, 'Customer can register');
  const wrong = await api('POST', '/api/auth/login', { email: ravi, password: 'wrong-password' });
  const unknown = await api('POST', '/api/auth/login', { email: `nobody.${mark}@college.edu`, password: 'wrong-password' });
  assert(wrong.http === 401 && unknown.http === 401 && wrong.error === unknown.error, 'A failed login does not show whether the email has an account');
  const old = await createCustomerUser({ name: 'Old User', email: `old.${mark}@college.edu`, password: 'abcd' });
  assert((await api('POST', '/api/auth/login', { email: old.email, password: 'abcd' })).http === 200, 'Existing shorter passwords still log in');
  const oldToken = jwt.sign({ userId: old.id, email: old.email, role: 'customer' }, JWT_SECRET);
  assert((await api('GET', '/api/auth/me', undefined, oldToken)).http === 200, 'Sessions from before this version keep working');
  assert((await api('PATCH', '/api/auth/profile', { password: 'another-long-one' }, first.token)).http === 400, 'Changing a password needs the current one');
  const changed = await api('PATCH', '/api/auth/profile', { password: 'another-long-one', currentPassword: 'long-enough' }, first.token);
  assert(changed.http === 200 && (await api('GET', '/api/auth/me', undefined, first.token)).http === 401 && (await api('GET', '/api/auth/me', undefined, changed.token)).http === 200, 'A password change signs out other devices only');
  const me = changed.token;

  const claimed = await createOrUpdateGoogleUser({ email: old.email, name: 'Google Name', googleId: 'g1' });
  assert(claimed.emailConfirmed === true && !claimed.passwordHash && claimed.name === 'Old User' && (await api('GET', '/api/auth/me', undefined, oldToken)).http === 401, 'Google sign-in confirms the email, removes the old password and keeps the saved name');
  await updateUserProfile(claimed.id!, { passwordHash: 'set-later' });
  assert((await createOrUpdateGoogleUser({ email: old.email, name: 'X Y' })).passwordHash === 'set-later', 'A password set after that is kept');

  for (let i = 0; i < 10; i++) await api('POST', '/api/auth/login', { email: `guess.${mark}@college.edu`, password: `guess-${i}` });
  assert((await api('POST', '/api/auth/login', { email: `guess.${mark}@college.edu`, password: 'guess-x' })).http === 429, 'Password guesses are limited');
  assert((await Promise.all(Array.from({ length: 20 }, () => countHit(`test-${mark}`, 864e5)))).sort((a, b) => a - b).join() === Array.from({ length: 20 }, (_, i) => i + 1).join(), 'Simultaneous tries are all counted');

  // Orders
  const cakeForOrder = (await getCakes())[0];
  const line = { cakeId: cakeForOrder.id, weightKey: cakeForOrder.weights[0].key, flavourKey: cakeForOrder.flavours[0].key, qty: 1 };
  const details = { name: 'Ravi Kumar', phone: '+91 98765 43210', email: ravi, rollNumber: '21BQ1A0501' };
  const orderBody = (extra = {}) => ({ customer: details, pickupDate: futureDate, cakeMessage: 'I <3 cake', items: [line], ...extra });
  const order = (extra = {}, token = me) => api('POST', '/api/orders', orderBody(extra), token);
  assert((await api('POST', '/api/orders', orderBody())).http === 401, 'Ordering needs a signed-in customer');
  const twins = await Promise.all([order({ clientRequestId: `req-${mark}` }), order({ clientRequestId: `req-${mark}` })]);
  const again = await order({ clientRequestId: `req-${mark}` });
  assert(new Set([...twins, again].map(o => o.orderId)).size === 1 && again.http === 200 && again.totalAmount === twins[0].totalAmount, 'The same request sent three times makes one order');
  const mineOrder = again.orderId;
  assert(again.order.customer.phone === '9876543210' && again.order.cakeMessage === 'I <3 cake', 'Order keeps the phone number and the message');
  assert((await order({ items: [{ ...line, qty: 21 }] })).http === 400 && (await order({ pickupDate: nowIST.plus({ days: 31 }).toFormat('yyyy-MM-dd') })).http === 400, 'At most 20 per line and 30 days ahead');
  await updateCakeInDb(cakeForOrder.id!, { isAvailable: false });
  const gone = await order({ items: [line, { ...line, cakeId: 'deleted-cake', cakeName: 'Old Cake' }] });
  await updateCakeInDb(cakeForOrder.id!, { isAvailable: true });
  assert(gone.http === 400 && gone.code === 'ITEM_UNAVAILABLE' && gone.error.includes(cakeForOrder.name) && gone.error.includes('Old Cake'), 'Unavailable cakes are named');

  // The payment page belongs to the customer who ordered
  const razorpayId = async (id: string) => (await findOrderByOrderId(id))!.payment.razorpayOrderId!;
  const open = (id: string, token = me) => api('GET', `/api/orders/${id}/payment`, undefined, token);
  const check = (id: string, token = me) => api('POST', `/api/orders/${id}/check-payment`, {}, token);
  const hook = (id: string, secret = 'hook-secret') => {
    const { body, signature } = fake.webhook(id, secret);
    return fetch(`${BASE}/api/razorpay/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': signature }, body }).then(r => r.status);
  };
  const stranger = (await register(`stranger.${mark}@college.edu`)).token;
  const pay = await open(mineOrder);
  assert(pay.http === 200 && pay.razorpay.orderId === await razorpayId(mineOrder) && pay.razorpay.keyId === 'rzp_test_x' && pay.customer.phone === '9876543210' && !pay.order, 'Customer can open the payment page');
  assert(pay.razorpay.secondsLeft > 0, 'Razorpay is told when payment closes');
  for (const [method, path] of [['GET', 'payment'], ['POST', 'check-payment']]) {
    const body = method === 'POST' ? {} : undefined;
    assert((await api(method, `/api/orders/${mineOrder}/${path}`, body, stranger)).http === 404 && (await api(method, `/api/orders/${mineOrder}/${path}`, body)).http === 401, `Nobody else can use ${path}`);
  }
  const oldPage = await api('POST', `/api/orders/${mineOrder}/payment-proof`, { utr: '400000000001' }, me);
  assert(oldPage.http === 410 && oldPage.error.includes('contact us'), 'A page from before Razorpay is told that UPI proof is over');

  // Placing an order: Razorpay first, and nothing half-made
  const payer = (await register(`payer.${mark}@college.edu`)).token;
  const placed = await order({}, payer);
  const remoteOrder = fake.orders.get(placed.razorpay.orderId)!;
  assert(placed.http === 201 && placed.test === true && remoteOrder.receipt === placed.orderId && remoteOrder.amount === placed.totalAmount * 100 && remoteOrder.request.payment.capture === 'automatic', 'A new order comes with its Razorpay order, which takes the money by itself');
  const priced = await order({ expectedTotal: placed.totalAmount - 1 }, payer);
  assert(priced.http === 409 && priced.code === 'PRICE_CHANGED' && (await order({ expectedTotal: placed.totalAmount }, payer)).http === 201, 'Nobody pays another total than the one they saw');
  const ordersOf = async (token: string) => (await api('GET', '/api/customer/orders', undefined, token)).orders.length;
  const ordersBefore = await ordersOf(payer);
  fake.mode = 'down';
  const down = await order({ clientRequestId: `down-${mark}` }, payer);
  fake.mode = 'slow';
  const hanging = await Promise.all([order({}, payer), open(placed.orderId, payer), check(placed.orderId, payer)]);
  assert(down.http === 503 && hanging.every(r => r.http === 503) && await ordersOf(payer) === ordersBefore, 'Razorpay down or silent: a clear answer and no half-made order');
  fake.mode = 'ok';
  assert((await order({ clientRequestId: `down-${mark}` }, payer)).http === 201, 'The same order works once Razorpay is back');

  // Paying: the browser and the webhook in any order, the webhook twice, and a payment that takes its time
  const confirmations = (id: string) => mails(ravi).filter(m => m.body.subject.includes('Order Confirmed') && m.body.subject.includes(id)).length;
  const paidOnce = async (id: string) => { const o = await findOrderByOrderId(id); return o?.status === 'PAID_VERIFIED' && o.payment.test === true && confirmations(id) === 1; };
  const first1 = placed.razorpay.orderId;
  assert(await hook(first1, 'wrong') === 400 && await hook(first1) === 200 && (await findOrderByOrderId(placed.orderId))?.status === 'PAYMENT_PENDING', 'A webhook with a wrong signature is refused, and a right one about an unpaid order changes nothing');
  fake.pay(first1);
  assert(await hook(first1) === 200 && await hook(first1) === 200 && await paidOnce(placed.orderId), 'The webhook alone confirms the order, and its repeat changes nothing');
  const after = await check(placed.orderId, payer);
  const reopened = await open(placed.orderId, payer);
  assert(after.paid === true && reopened.http === 400 && reopened.status === 'PAID_VERIFIED' && !reopened.razorpay, 'The browser then hears that it is paid, and cannot pay again');

  const shopper = (await register(`shopper.${mark}@college.edu`)).token;
  const second = await order({}, shopper);
  const failed = second.razorpay.orderId;
  fake.pay(failed, 'failed');
  const afterFailure = await check(second.orderId, shopper);
  assert(afterFailure.paid === false && afterFailure.checking === false && (await open(second.orderId, shopper)).razorpay.orderId === failed, 'After a failed payment the same order can be paid');
  fake.pay(failed, 'created', { at: Date.now() - 11 * 60_000 });
  assert((await check(second.orderId, shopper)).checking === false, 'A UPI request nobody approved stops counting after ten minutes');
  fake.pay(failed, 'created');
  const waiting = [await check(second.orderId, shopper), await open(second.orderId, shopper)];
  fake.orders.get(failed)!.payments.at(-1)!.status = 'authorized';
  waiting.push(await open(second.orderId, shopper));
  assert(waiting.every(w => w.checking === true && !w.razorpay && !w.paid), 'While a payment is on its way nobody is asked to pay again');
  fake.pay(failed);
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  const noSecret = await hook(failed);
  const both2 = await Promise.all([check(second.orderId, shopper), open(second.orderId, shopper), check(second.orderId, shopper)]);
  assert(noSecret === 400 && both2[0].paid && both2[1].status === 'PAID_VERIFIED' && await paidOnce(second.orderId), 'Without a webhook secret the browser still confirms it, once, with two tabs open');
  process.env.RAZORPAY_WEBHOOK_SECRET = 'hook-secret';
  assert(await hook(failed) === 200 && await paidOnce(second.orderId), 'A webhook after the browser changes nothing');
  assert(!sentOut.some(m => m.url.includes('sheet.test')), 'Practice orders are not copied to the sheet of real sales');

  // The server stopped between saving the payment and sending the messages: the repeated webhook sends them
  const third = await order({}, shopper);
  fake.pay(third.razorpay.orderId);
  await confirmRazorpayOrder(third.razorpay.orderId);
  const unsent = confirmations(third.orderId);
  await hook(third.razorpay.orderId);
  assert(unsent === 0 && confirmations(third.orderId) === 1, 'Messages that never went out are sent when the webhook comes again');

  const fourth = await order({}, shopper);
  const refundMails = (id: string) => mails('owner@test.example').filter(m => m.body.subject === `[TEST] A refund may be needed: ${id}`).length;
  fake.pay(fourth.razorpay.orderId, 'captured', { amount: 100 });
  const tooLittle = [await check(fourth.orderId, shopper), await check(fourth.orderId, shopper)];
  assert(tooLittle.every(t => !t.paid && t.checking) && (await findOrderByOrderId(fourth.orderId))?.status === 'PAYMENT_PENDING' && refundMails(fourth.orderId) === 1, 'A wrong amount does not confirm the order; the owner is emailed once');

  // Orders from before Razorpay
  const raviId = jwt.decode(me) as any;
  const oldOrder = (id: string, extra: any = {}) => saveOrder({ ...orderDoc, orderId: `CC-${id}${mark.slice(-6)}`, userId: raviId.userId, ...extra }).then(o => o.orderId);
  const sentDetails = (verificationStatus: string) => ({ payment: { ...orderDoc.payment, utr: '412345678901', screenshotUrl: 'https://example.com/a.jpg', submittedAt: new Date().toISOString(), verificationStatus } });
  const real = await oldOrder('U');
  const notNow = await open(real);
  assert(notNow.http === 400 && notNow.error.includes('don’t pay again') && !(await findOrderByOrderId(real))!.payment.test && !await razorpayId(real), 'Practice keys never touch a real order');
  const oldPending = await oldOrder('P', { payment: { ...orderDoc.payment, test: true } });
  const count = fake.orders.size;
  const tabs = await Promise.all([1, 2, 3].map(() => open(oldPending)));
  assert(new Set(tabs.map(t => t.razorpay.orderId)).size === 1 && tabs[0].razorpay.orderId === await razorpayId(oldPending) && fake.orders.size > count && tabs.every(t => t.mayHavePaid), 'An old unpaid order can be paid, with one Razorpay order however many tabs ask');
  const rejected = await oldOrder('J', { customer: { ...orderDoc.customer, email: ravi }, status: 'PAYMENT_SUBMITTED', ...sentDetails('SUBMITTED') });
  const oldSent = await oldOrder('S', { status: 'PAYMENT_SUBMITTED', ...sentDetails('SUBMITTED') });
  const shut = await open(oldSent);
  assert(shut.http === 400 && shut.error.includes('don’t pay again') && !shut.razorpay, 'A customer whose UPI details are being checked is not asked to pay');
  await updateOrderStatusInDb(mineOrder, 'PAYMENT_SUBMITTED', { utr: '412345678999', verificationStatus: 'SUBMITTED' });

  // A real payment: as a practice order, but not marked as one
  const soldId = `CC-G${mark.slice(-6)}`;
  const soldRemote = await createRazorpayOrder(soldId, orderDoc.totalAmount);
  await oldOrder('G', { payment: { method: 'RAZORPAY', razorpayOrderId: soldRemote, verificationStatus: 'PENDING' } });
  fake.pay(soldRemote);
  await hook(soldRemote);
  await hook(soldRemote);
  const sheet = sentOut.filter(m => m.url.includes('sheet.test') && m.body.orderId === soldId);
  assert(sheet.length === 1 && sheet[0].body.status === 'PAID_VERIFIED' && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(sheet[0].body.date), 'One sheet row per paid order, in India time');

  // After the cutoff
  const lateId = await oldOrder('L', { pickupDate: new Date(`${todayDate}T00:00:00.000Z`) });
  const latePage = await open(lateId);
  assert(latePage.http === 400 && latePage.error.includes('closed') && !latePage.razorpay, 'After the cutoff nothing can be paid');

  // Admin
  const adminLogin = await api('POST', '/api/admin/login', { email: 'admin@cakecampus.edu', password: 'NewSecret#2026' });
  const boss = adminLogin.token;
  assert(adminLogin.http === 200 && adminLogin.mustChangePassword === undefined, 'Admin can log in');
  const mustChange = jwt.sign({ adminId: changedAdmin!.id, email: changedAdmin!.email, pw: createHash('sha256').update(changedAdmin!.passwordHash).digest('hex').slice(0, 16), mustChange: true }, JWT_SECRET);
  const blocked = await api('GET', '/api/admin/orders', undefined, mustChange);
  assert(blocked.http === 403 && blocked.code === 'MUST_CHANGE_PASSWORD' && (await api('GET', '/api/admin/me', undefined, mustChange)).mustChangePassword === true, 'An admin with the old first password can only change it');
  assert((await api('GET', '/api/admin/orders', undefined, me)).http === 401, 'A customer session is not an admin session');

  const status = (id: string, to: string, extra = {}) => api('PATCH', `/api/admin/orders/${id}/status`, { status: to, ...extra }, boss);
  const decide = (id: string, decision: string) => api('PATCH', `/api/admin/orders/${id}/verify-payment`, { decision }, boss);
  const early = await status(mineOrder, 'COMPLETED');
  assert(early.http === 409 && early.order.status === 'PAYMENT_SUBMITTED' && (await status(mineOrder, 'PAID_VERIFIED')).http === 409, 'An unverified order cannot be moved on');
  const before = mails(ravi).length;
  const verifies = await Promise.all([decide(mineOrder, 'VERIFY'), decide(mineOrder, 'VERIFY'), decide(mineOrder, 'REJECT')]);
  assert(verifies.filter(v => v.http === 200).length === 1 && verifies.filter(v => v.http === 409 && v.order).length === 2, 'Simultaneous admin decisions: the first wins');
  if ((await findOrderByOrderId(mineOrder))?.status === 'PAYMENT_REJECTED') { await status(mineOrder, 'PAYMENT_SUBMITTED'); await decide(mineOrder, 'VERIFY'); }
  assert((await status(mineOrder, 'PREPARING')).http === 200 && (await status(mineOrder, 'PREPARING')).http === 409 && (await status(mineOrder, 'READY_FOR_PICKUP', { from: 'PAID_VERIFIED' })).http === 409, 'Repeated or outdated status changes are refused');
  const refusedDelete = await api('DELETE', '/api/admin/orders', { orderIds: [mineOrder, lateId] }, boss);
  assert(refusedDelete.http === 409 && refusedDelete.error.includes(mineOrder) && !!(await findOrderByOrderId(lateId)), 'Paid, unfinished orders are not deleted, nor anything with them');
  assert((await status(mineOrder, 'COMPLETED')).http === 200 && mails(ravi).slice(before).filter(m => m.body.subject.includes('Order Confirmed')).length === 1, 'The confirmation is emailed once');
  const receipt = mails(ravi).find(m => m.body.subject.includes('Order Confirmed'))!;
  assert(receipt.body.html.includes('I &#60;3 cake') && !receipt.body.html.includes('I <3 cake'), 'Customer text is escaped in emails');
  await decide(rejected, 'REJECT');
  assert(mails(ravi).some(m => m.body.subject.includes(rejected) && m.body.subject.includes("couldn't confirm")), 'A rejected customer is told by email');

  const page1 = await api('GET', '/api/admin/orders?limit=2', undefined, boss);
  const page2 = await api('GET', `/api/admin/orders?limit=3&before=${encodeURIComponent(page1.orders[1].createdAt)}`, undefined, boss);
  assert(page1.orders.length === 2 && page1.hasMore === true && page1.orders[0].createdAt >= page1.orders[1].createdAt && page2.orders.some((o: any) => o.orderId === page1.orders[1].orderId), 'Orders come in pages, newest first');
  const found = await api('GET', `/api/admin/orders?search=${mineOrder.toLowerCase()}&status=COMPLETED`, undefined, boss);
  assert(found.orders.length === 1 && found.orders[0].orderId === mineOrder && (await api('GET', '/api/admin/orders?search=.*', undefined, boss)).orders.length === 0, 'Order search is literal and ignores case');
  assert(found.waitingPayments === (await api('GET', '/api/admin/orders?status=PAYMENT_SUBMITTED', undefined, boss)).orders.length, 'Waiting payments are counted whatever the filters');

  const point = await api('PATCH', '/api/admin/settings/pickup-point', { pickupPoint: 'Main gate' }, boss);
  assert(point.pickupPoint === 'Main gate' && (await api('GET', '/api/admin/settings', undefined, boss)).pickupPoint === 'Main gate' && (await api('GET', '/api/colleges')).colleges.some((c: any) => c.code === 'VVITU' && c.pickupPoint === 'Main gate'), 'The pickup point can be changed');
  const item = { name: 'Test Item', weights: [{ key: '1kg', price: 1 }], flavours: [{ key: 'Original', extra: 0 }] };
  const egg = await api('POST', '/api/admin/cakes', { ...item, isEggless: false }, boss);
  assert((await api('POST', '/api/admin/cakes', item, boss)).http === 400 && egg.cake.dietary === 'egg', 'A new item needs an explicit egg or eggless choice');
  await deleteCakeInDb(egg.cake.id);

  // Razorpay: money for a cancelled order, and money after the cutoff
  const fresh = (await register(`fresh.${mark}@college.edu`)).token;
  const cancelled2 = await order({}, fresh);
  await status(cancelled2.orderId, 'CANCELLED');
  assert((await open(cancelled2.orderId, fresh)).error.includes('cancelled'), 'A cancelled order cannot be paid');
  fake.pay(cancelled2.razorpay.orderId);
  isMailDown = true;
  const checks = await Promise.all([1, 2].map(() => check(cancelled2.orderId, fresh)));
  isMailDown = false;
  await hook(cancelled2.razorpay.orderId);
  await hook(cancelled2.razorpay.orderId);
  assert(checks.every(c => c.status === 'CANCELLED') && checks.some(c => c.paid === true) && refundMails(cancelled2.orderId) === 1, 'Money for a cancelled order: the owner is emailed once, also when the first try failed');
  assert((await open(cancelled2.orderId, fresh)).error.includes('your payment reached us'), 'The customer of a cancelled, paid order is told so');
  const lateOnline = await oldOrder('R', { pickupDate: new Date(`${todayDate}T00:00:00.000Z`), payment: { method: 'RAZORPAY', test: true, verificationStatus: 'PENDING' } });
  const lateRemote = (await razorpayCheckout((await findOrderByOrderId(lateOnline))!)).orderId;
  fake.pay(lateRemote);
  const lateCheck = await check(lateOnline);
  assert(lateCheck.paid === true && lateCheck.late === true, 'A Razorpay payment after the cutoff is marked late');

  const connected = (await api('GET', '/api/admin/settings', undefined, boss)).payments;
  fake.mode = 'refused';
  const refusedKeys = (await api('GET', '/api/admin/settings', undefined, boss)).payments;
  fake.mode = 'ok';
  assert(connected.mode === 'test' && connected.webhook === true && connected.keysRefused === false && refusedKeys.keysRefused === true, 'The admin page knows about test keys and about keys Razorpay refuses');

  // Without Razorpay keys, on a second server with its own empty store
  const noKeys = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    stdio: 'ignore', env: { ...process.env, PORT: String(PORT + 2), MONGODB_URI: '', RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'cakecampus-test-')) }
  });
  process.on('exit', () => noKeys.kill());
  const other = async (method: string, url: string, body?: unknown, token?: string): Promise<any> => {
    const r = await fetch(`http://127.0.0.1:${PORT + 2}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
    return { ...(await r.json()), http: r.status };
  };
  for (let i = 0; i < 100 && !await other('GET', '/api/health').catch(() => null); i++) await new Promise(r => setTimeout(r, 200));
  const guest = (await other('POST', '/api/auth/register', { name: 'Ravi Kumar', email: ravi, password: 'long-enough' })).token;
  const paused = await other('POST', '/api/orders', orderBody(), guest);
  assert((await other('GET', '/api/config')).payments === 'off' && paused.http === 503 && paused.code === 'PAYMENT_NOT_CONFIGURED' && (await other('GET', '/api/customer/orders', undefined, guest)).orders.length === 0, 'Without Razorpay keys ordering is paused and nothing is created');
  noKeys.kill();

  const broken = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert(broken.status === 400 && !!(await broken.json()).error, 'A damaged request gets a plain answer');
  console.log(`\n🎉 Test Suite Completed: ${passed}/${total} assertions passed.`);
}

runTests().then(() => process.exit(), err => {
  console.error('Test error:', err);
  process.exit(1);
});
