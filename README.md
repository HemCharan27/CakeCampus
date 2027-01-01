# 🎂 CakeCampus - Campus Cake Pre-Order Portal

**CakeCampus** is a dedicated web application for college students to pre-order fresh artisanal cakes for scheduled pickup at a fixed on-campus counter (**“CakeCampus Point”**).

---

## 🚀 Key Features & Business Rules

1. **Strict Pre-Order Cutoff Enforcement**:
   - For pickup on date **D**, orders must be placed before **(D - 1) 6:00 PM IST** (`Asia/Kolkata`).
   - If current time exceeds the cutoff, orders for next-day pickup are blocked on both client date picker and server validation.
2. **Fixed On-Campus Pickup**:
   - One pickup point, changed on the admin page. Pickup is at most 30 days ahead.
3. **Configurable Campus Handling Charge**:
   - Current default is ₹50 per order; admins can update it from the protected settings endpoint.
4. **Cart Line Items Limit & Deduplication**:
   - Maximum **3 distinct line items** per order, 1 to 20 of each.
   - Adding the same cake with the identical weight, flavour, toppings, and add-ons automatically increments the quantity instead of creating a duplicate line item.
5. **Dynamic Item Options & Server-Side Recalculation**:
   - **Weight**: 0.5kg, 1kg, 2kg
   - **Flavours**: e.g., Chocolate, Vanilla (+₹10), Red Velvet (+₹20)
   - **Toppings**: e.g., Choco chips (+₹10), Oreo (+₹20), Fresh Berries (+₹25)
   - **Add-ons**: Candles (+₹10), Knife (+₹10), Sparkler Candle (+₹25)
   - Unit price and totals are validated and calculated securely on the server to prevent price tampering.
6. **Online Payment Only (Razorpay)**:
   - One button, **Pay ₹X**, places the order and opens Razorpay's window, with UPI first.
   - Orders are created as `PAYMENT_PENDING` and become `PAID_VERIFIED` once Razorpay tells the server the money arrived. The browser's word is never enough.
   - The customer and the admin then get a WhatsApp message and an email.
   - An unpaid order can be paid from **My orders** until the 6 PM cutoff.
   - Without Razorpay keys the menu and cart work, but ordering is paused.
   - UPI orders from before Razorpay still show, and the admin can verify or reject them by hand.
7. **MongoDB (Operational Source of Truth) & Notion Admin Mirror**:
   - Full operational order data is stored in MongoDB (`cakes` and `orders` collections).
   - Real-time mirroring to Notion database ("CakeCampus Orders") for easy administrative viewing.
8. **Transactional Email Notifications**:
   - The customer is emailed when a payment is confirmed or rejected; the owner when an order is paid or a refund may be needed.
9. **Order Tracking**:
   - Customers see their own orders after signing in.
   - Canonical status workflow: `PAYMENT_PENDING` → `PAID_VERIFIED` → `PREPARING` → `READY_FOR_PICKUP` → `COMPLETED` (or `CANCELLED`). Everything from `PREPARING` on needs a verified payment. `PAYMENT_SUBMITTED` and `PAYMENT_REJECTED` are for UPI orders from before Razorpay.
10. **Password-Protected Admin Portal**:
    - Accessible at `/admin` with the admin account's email and password.
    - Order status updates that automatically mirror back to Notion.

---

## 🛠️ Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Canvas Confetti
- **Backend**: Node.js, Express, Mongoose (MongoDB), Luxon (Timezones), Resend (email), Notion SDK (`@notionhq/client`)

---

## 🏃 Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in `ADMIN_DEFAULT_PASSWORD` and `JWT_SECRET`. The file explains the rest.
Ordering needs Razorpay test keys, or the stand-in described at the top of `test-razorpay.ts`.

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
npm test            # everything
npm run test:e2e    # the server only
```
The server tests use a temporary folder and ports 4108 to 4111 (`TEST_PORT` and the two after it), and send nothing to other
services: `test-razorpay.ts` stands in for Razorpay.
Set `TEST_MONGODB_URI` to an empty throwaway MongoDB to run them against a real database as well.

### Deploying on Vercel

The site and the API deploy together: `vercel.json` sends `/api/*` to the Express app
(`api/index.ts`) and everything else to the frontend. Set these in
**Settings → Environment Variables**, then redeploy:

- `MONGODB_URI` (required; in Atlas, Network Access must allow `0.0.0.0/0`)
- `JWT_SECRET` (required; a long random value)
- `ADMIN_DEFAULT_PASSWORD` (password for the first admin account on a new database; without it none is created. Change it later with **Change password** on the admin page)
- `VITE_FIREBASE_*` (all values from the Firebase console; also used to verify Google Sign-In)
- `RESEND_API_KEY`, `MAIL_FROM`, `OWNER_EMAIL` (order emails. Without `RESEND_API_KEY` no email is sent, also not to the owner.
  The default sender can only write to your own Resend address: verify a domain in Resend and set `MAIL_FROM`)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (payments, see below; without the two keys ordering is paused)
- `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `ADMIN_WHATSAPP_NUMBER` (WhatsApp messages, see below)

The API answers with a 503 whose `detail` names the problem if the database or `JWT_SECRET` is missing.
Check `/api/health` after deploying.

### Setting up Razorpay

Nobody can order until the keys are set. The admin page says whether Razorpay is off, in practice (test) mode or live.

First in test mode, where no money moves:

1. Create an account at razorpay.com and switch the dashboard to **Test Mode**.
2. **Account & Settings → API Keys → Generate Key**. In Vercel, save the Key ID (`rzp_test_…`) as `RAZORPAY_KEY_ID` and the
   secret as `RAZORPAY_KEY_SECRET`. Razorpay shows the secret only once.
3. **Account & Settings → Webhooks**: add `https://cake-campus.vercel.app/api/razorpay/webhook`, tick only the
   `order.paid` event, and make up a long random secret. Save the same secret in Vercel as `RAZORPAY_WEBHOOK_SECRET`.
4. **Account & Settings → Payment Capture**: choose **automatic**. Each order also asks for automatic capture, because a payment
   that isn't captured never confirms an order, and Razorpay sends it back.
5. Redeploy and place an order. The UPI ID `success@razorpay` pays and `failure@razorpay` fails. Practice orders are marked
   **Test** and aren't copied to Google Sheets or Notion.

Then live:

6. Finish Razorpay's identity, bank and website checks. They look for the site's policies, which are at `/policies`.
7. Switch the dashboard to **Live Mode** and repeat steps 2 to 4. Live mode has its own keys and its own webhook.
   Replace all three values in Vercel and redeploy.
8. Place one small real order, see it turn to paid on the admin page, then refund it in the Razorpay dashboard.

Unpaid orders made with test keys can still be paid after the change: they get a live Razorpay order. Cancel practice orders
that are marked as paid.

A payment that arrives after the 6 PM cutoff is confirmed but marked late. If money arrives for a cancelled order,
the order stays cancelled and the owner is emailed that a refund may be needed. Refunds are made in the Razorpay dashboard.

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

### Google Sheet

With `GOOGLE_SHEETS_WEBHOOK_URL` set, each order adds **one row** when it is paid, with India time.
Later changes (such as cancelled) are not written to the sheet, so use the admin page as the baking list.

---

## 📡 API Reference

Errors are `{ error, code? }`. `429` means too many tries. `503` with `code: "TEMPORARY"` means the database or server
has a problem; only `401` means the session has ended. Customer and admin routes need `Authorization: Bearer <token>`.

- `GET /api/cakes`, `GET /api/cakes/:id` — The menu
- `POST /api/orders` — Create a `PAYMENT_PENDING` order with its Razorpay order (customer). The same `clientRequestId` returns the same order.
  `409` with `PRICE_CHANGED` if `expectedTotal` is no longer right, `503` with `PAYMENT_NOT_CONFIGURED` while ordering is paused
- `GET /api/orders/:orderId/payment` — What opens Razorpay for the customer's own order, or `checking` while a payment may be on its way
- `POST /api/orders/:orderId/check-payment` — Ask Razorpay whether the order is paid (customer)
- `POST /api/razorpay/webhook` — Razorpay's signed `order.paid` notification
- `GET /api/orders/track?orderId=CC-XXXXXX&phone=...` — Order status by order ID and phone or email
- `GET /api/admin/orders?limit=&before=&status=&pickupDate=&search=` — One page of orders, newest first
- `DELETE /api/admin/orders` — Delete orders; refused while a paid order isn't completed or cancelled
- `PATCH /api/admin/orders/:orderId/verify-payment` — Verify or reject a UPI payment from before Razorpay
- `PATCH /api/admin/orders/:orderId/status` — Change the order status
- `GET /api/admin/settings`, `PATCH /api/admin/settings/delivery-charge`, `PATCH /api/admin/settings/pickup-point`
