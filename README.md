# 🎂 CakeCampus - Campus Cake Pre-Order Portal

**CakeCampus** is a dedicated web application for college students to pre-order fresh artisanal cakes for scheduled pickup at a fixed on-campus counter (**“CakeCampus Point”**).

---

## 🚀 Key Features & Business Rules

1. **Strict Pre-Order Cutoff Enforcement**:
   - For pickup on date **D**, orders must be placed before **(D - 1) 6:00 PM IST** (`Asia/Kolkata`).
   - If current time exceeds the cutoff, orders for next-day pickup are blocked on both client date picker and server validation.
2. **Fixed On-Campus Pickup**:
   - Fixed pickup point at **CakeCampus Point** (Student Activity Center Ground Floor).
3. **Configurable Delivery Charge**:
   - Current default is ₹50 per order; admins can update it from the protected settings endpoint.
4. **Cart Line Items Limit & Deduplication**:
   - Maximum **3 distinct line items** per order.
   - Adding the same cake with the identical weight, flavour, toppings, and add-ons automatically increments the quantity instead of creating a duplicate line item.
5. **Dynamic Item Options & Server-Side Recalculation**:
   - **Weight**: 0.5kg, 1kg, 2kg
   - **Flavours**: e.g., Chocolate, Vanilla (+₹10), Red Velvet (+₹20)
   - **Toppings**: e.g., Choco chips (+₹10), Oreo (+₹20), Fresh Berries (+₹25)
   - **Add-ons**: Candles (+₹10), Knife (+₹10), Sparkler Candle (+₹25)
   - Unit price and totals are validated and calculated securely on the server to prevent price tampering.
6. **Automatic Payment Verification (Razorpay)**:
   - Orders are created as `PAYMENT_PENDING` and become `PAID_VERIFIED` once Razorpay confirms the money arrived.
   - The customer and the admin then get a WhatsApp message and an email.
   - Without Razorpay keys, checkout falls back to a UPI QR, UTR and screenshot that an admin verifies by hand.
7. **MongoDB (Operational Source of Truth) & Notion Admin Mirror**:
   - Full operational order data is stored in MongoDB (`cakes` and `orders` collections).
   - Real-time mirroring to Notion database ("CakeCampus Orders") for easy administrative viewing.
8. **Transactional Email Notifications**:
   - Automated customer emails for order receipt and payment verification.
9. **Real-time Order Tracking**:
   - Students can track their order lifecycle using their **Order ID** (`CC-XXXXXX`) and phone number or email.
   - Canonical status workflow: `PAYMENT_PENDING` → `PAYMENT_SUBMITTED` → `PAID_VERIFIED` → `PREPARING` → `READY_FOR_PICKUP` → `COMPLETED` (or `CANCELLED`).
10. **Password-Protected Admin Portal**:
    - Accessible at `/admin` with the admin account's email and password.
    - Real-time order status updates that automatically mirror back to Notion.

---

## 🛠️ Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Canvas Confetti
- **Backend**: Node.js, Express, Mongoose (MongoDB), Luxon (Timezones), Nodemailer, Notion SDK (`@notionhq/client`)

---

## 🏃 Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env`:
```env
API_PORT=4000
FRONTEND_URL=http://localhost:3000
MONGODB_URI=mongodb://localhost:27017/cakecampus
ADMIN_PASSWORD=admin123
CAMPUS_UPI_ID=cakecampus@okhdfcbank
CAMPUS_UPI_PAYEE_NAME=CakeCampus
NOTION_TOKEN=secret_your_notion_token
NOTION_DATABASE_ID=your_notion_database_id
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
MAIL_FROM=CakeCampus Orders <orders@cakecampus.edu>
OWNER_EMAIL=admin@cakecampus.edu
```

*(Note: The app includes an integrated local store fallback if MongoDB or Notion keys are not configured.)*

### 3. Run the Backend API Server
```bash
npm run server
```

### 4. Run the Frontend Development Server
```bash
npm run dev
```

### 5. Run Automated Tests
```bash
npm run test:e2e
```

### Deploying on Vercel

The site and the API deploy together: `vercel.json` sends `/api/*` to the Express app
(`api/index.ts`) and everything else to the frontend. Set these in
**Settings → Environment Variables**, then redeploy:

- `MONGODB_URI` (required; in Atlas, Network Access must allow `0.0.0.0/0`)
- `JWT_SECRET` (required; a long random value)
- `ADMIN_DEFAULT_PASSWORD` (password for the first admin account on a new database; change it later with **Change password** on the admin page)
- `VITE_FIREBASE_*` (all values from the Firebase console; also used to verify Google Sign-In)
- `RESEND_API_KEY`, `MAIL_FROM`, `OWNER_EMAIL` (order emails)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (automatic payments, see below)
- `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `ADMIN_WHATSAPP_NUMBER` (WhatsApp messages, see below)
- `CAMPUS_UPI_ID`, `CAMPUS_UPI_PAYEE_NAME` (manual payments, used only without Razorpay)

The API answers with a 503 that names the problem if the database or `JWT_SECRET` is missing.
Check `/api/health` after deploying.

### Setting up Razorpay

Razorpay is off, and customers pay by UPI QR, until these keys are set. When you turn it on, also update the payment
wording in `HomeScreen.tsx`, `ContactScreen.tsx` and `OrderTrackScreen.tsx`, which describes the UTR and screenshot.

1. Create an account at razorpay.com and finish the ID and bank verification. Test mode works before that.
2. **Account & Settings → API Keys**: generate a key. Save the ID and secret as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
3. **Account & Settings → Webhooks**: add `https://cake-campus.vercel.app/api/razorpay/webhook`, tick only the
   `order.paid` event, and make up a long random secret. Save the same secret as `RAZORPAY_WEBHOOK_SECRET`.
4. Leave payment capture on **automatic** (the default). Payments that aren't captured never confirm an order.

Try it with test keys first. Live mode needs its own keys and its own webhook.

### Setting up WhatsApp

1. At developers.facebook.com, create a Business app and add WhatsApp. Register a sending number that is **not**
   the admin's own number, and add a payment method.
2. Save its Phone number ID as `WHATSAPP_PHONE_NUMBER_ID`, and a **permanent** System User token with the
   `whatsapp_business_messaging` permission as `WHATSAPP_TOKEN`. The token on the setup page expires within a day.
3. Set `ADMIN_WHATSAPP_NUMBER` with the country code, for example `919876543210`.
4. In WhatsApp Manager, create these two templates. Category **Utility**, language **English** (`en`), names exactly as shown:

`cakecampus_order_confirmed`
```
Hi {{1}}, your CakeCampus order {{2}} is confirmed. We have received your payment of ₹{{3}}. Collect your cake on {{4}} at {{5}}. Please show your order ID at the counter.
```

`cakecampus_new_order`
```
New paid order {{1}} for ₹{{2}}.
Customer: {{3}}
Items: {{4}}
Message on cake: {{5}}
Pickup: {{6}}
Payment reference: {{7}}
Please prepare it in time for pickup.
```

If a message can't be sent, the order is still confirmed and the reason is in the server logs.

---

## 📡 API Reference

- `GET /api/cakes` — Fetch list of available cakes with options & prices
- `GET /api/cakes/:id` — Fetch details for a specific cake
- `POST /api/orders` — Create a `PAYMENT_PENDING` order + UPI instructions + Notion row
- `POST /api/orders/:orderId/check-payment` — Ask Razorpay whether the order is paid
- `POST /api/razorpay/webhook` — Razorpay's signed `order.paid` notification
- `POST /api/orders/:orderId/payment-proof` — Submit UTR and optional screenshot URL
- `PATCH /api/admin/orders/:orderId/verify-payment` — Admin verify or reject payment
- `PATCH /api/admin/settings/delivery-charge` — Update the configurable delivery charge
- `GET /api/orders/track?orderId=CC-XXXXXX&phone=...` — Student order tracking
- `GET /api/admin/orders` — List all orders (requires `X-Admin-Password`)
- `PATCH /api/admin/orders/:orderId/status` — Update order status and sync to Notion (requires `X-Admin-Password`)
