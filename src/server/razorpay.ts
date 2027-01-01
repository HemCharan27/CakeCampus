import Razorpay from 'razorpay';
import { findOrderByOrderId, flagOrder, saveRazorpayOrderId, updateOrderStatusInDb } from './models.js';
import { cutoffTime } from './pricingAndCutoff.js';
import { sendRefundNotice } from './emailService.js';
import { OrderDocument, OrderStatus } from './types.js';
import { withTimeout } from './withTimeout.js';

const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_TEST_API_URL } = process.env;

/** null until the keys are set; nobody can order until then */
export const razorpay = RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET
  ? new Razorpay({ key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET })
  : null;
/** 'test' takes practice payments only: no real money moves */
export const paymentMode = !razorpay ? 'off' : RAZORPAY_KEY_ID!.startsWith('rzp_test_') ? 'test' : 'live';
console.log({ off: '⚠️ Razorpay keys not set. Nobody can order until they are.', test: '💳 Razorpay configured with TEST keys.', live: '💳 Razorpay configured.' }[paymentMode]);

// For the automatic tests only, never on the real site: send Razorpay's API calls to a local stand-in
if (RAZORPAY_TEST_API_URL && paymentMode === 'test' && !process.env.VERCEL) (razorpay as any).api.rq.defaults.baseURL = RAZORPAY_TEST_API_URL;

const AWAITING_PAYMENT: OrderStatus[] = ['PAYMENT_PENDING', 'PAYMENT_SUBMITTED', 'PAYMENT_REJECTED'];
const paise = (rupees: number) => Math.round(rupees * 100);
const FIVE_DAYS = 7200; // minutes, the longest Razorpay allows

/** Creates the Razorpay order. `capture` takes the money by itself, whatever the dashboard is set to. */
export const createRazorpayOrder = async (orderId: string, totalAmount: number): Promise<string> =>
  (await withTimeout(razorpay!.orders.create({
    amount: paise(totalAmount),
    currency: 'INR',
    receipt: orderId,
    payment: { capture: 'automatic', capture_options: { automatic_expiry_period: FIVE_DAYS, manual_expiry_period: FIVE_DAYS, refund_speed: 'normal' } }
  }))).id;

/** This order's Razorpay order. One made with test keys means nothing to the live keys, and the other way round. */
export const razorpayIdOf = (order: OrderDocument): string | undefined =>
  Boolean(order.payment.test) === (paymentMode === 'test') ? order.payment.razorpayOrderId : undefined;

/** What the browser needs to open Razorpay for this order. One Razorpay order each, so it can't be paid twice. */
export const razorpayCheckout = async (order: OrderDocument): Promise<{ keyId: string; orderId: string; secondsLeft: number }> => {
  let id = razorpayIdOf(order);
  if (!id) {
    await saveRazorpayOrderId(order.orderId, await createRazorpayOrder(order.orderId, order.totalAmount), paymentMode === 'test', order.payment.razorpayOrderId);
    const saved = await findOrderByOrderId(order.orderId); // another request may have been first: then theirs counts
    id = saved && razorpayIdOf(saved);
    if (!id) throw new Error(`Could not save the Razorpay order for ${order.orderId}`);
  }
  return { keyId: RAZORPAY_KEY_ID!, orderId: id, secondsLeft: Math.max(0, Math.floor((cutoffTime(order.pickupDate) - Date.now()) / 1000)) };
};

/** True if Razorpay refuses the saved keys. Anything else, such as no answer, is not the keys' fault. */
export const keysRefused = async (): Promise<boolean> =>
  Boolean(razorpay) && withTimeout(razorpay!.orders.all({ count: 1 }), 4000).then(() => false, err => err?.statusCode === 401);

const STILL_PAYING = 10 * 60; // seconds: a UPI request that isn't approved by then has run out

/**
 * True while a payment for this order may still arrive, so the customer must not be asked to pay again.
 * `authorized` means the bank has agreed but Razorpay has not taken the money yet.
 */
export const paymentOnItsWay = async (razorpayOrderId: string): Promise<boolean> => {
  const { items } = await withTimeout(razorpay!.orders.fetchPayments(razorpayOrderId));
  return items.some(p => p.status === 'authorized' || p.status === 'captured' ||
    (p.status === 'created' && p.created_at > Date.now() / 1000 - STILL_PAYING));
};

/** Tells the owner once. If the email fails, the next check of this payment tries again. */
const tellOwnerOnce = async (order: OrderDocument, paymentId: string) => {
  if (await flagOrder(order.orderId, 'refundNoticeSent') && !await sendRefundNotice(order.orderId, paymentId, order)) {
    await flagOrder(order.orderId, 'refundNoticeSent', false);
  }
};

/**
 * Asks Razorpay whether the money arrived and, if so, marks our order as paid.
 * Returns the order only to the one caller that confirmed it, so messages go out once
 * even when the webhook and the customer's browser get here together.
 */
export const confirmRazorpayOrder = async (razorpayOrderId: string): Promise<OrderDocument | null> => {
  if (!razorpay) return null;
  const paidOrder = await withTimeout(razorpay.orders.fetch(razorpayOrderId));
  if (paidOrder.status !== 'paid') return null;

  const orderId = String(paidOrder.receipt || '');
  const order = await findOrderByOrderId(orderId);
  if (!order) {
    console.error(`⚠️ Razorpay order ${razorpayOrderId} was paid, but order "${orderId}" does not exist. Refund it from the Razorpay dashboard.`);
    await sendRefundNotice(orderId, razorpayOrderId);
    return null;
  }
  if (paidOrder.currency !== 'INR' || paidOrder.amount_paid < paise(order.totalAmount)) {
    console.error(`⚠️ Razorpay order ${razorpayOrderId} does not cover the total of ${orderId}. Check it by hand.`);
    await tellOwnerOnce(order, razorpayOrderId);
    return null;
  }

  const { items } = await withTimeout(razorpay.orders.fetchPayments(razorpayOrderId));
  const captured = items.find(p => p.status === 'captured');
  if (!captured) throw new Error(`No captured payment on paid Razorpay order ${razorpayOrderId}`);
  const payment = {
    method: 'RAZORPAY' as const,
    razorpayPaymentId: captured.id,
    utr: captured.acquirer_data?.rrn || captured.id, // the bank reference for UPI
    verifiedAt: new Date().toISOString(),
    verifiedByAdminId: 'razorpay',
    rejectionReason: '',
    late: (captured.created_at ? captured.created_at * 1000 : Date.now()) > cutoffTime(order.pickupDate) || undefined,
    verificationStatus: 'VERIFIED' as const
  };

  const confirmed = await updateOrderStatusInDb(orderId, 'PAID_VERIFIED', payment, undefined, AWAITING_PAYMENT);
  if (confirmed) return confirmed;

  // Someone else changed the order first
  const current = await findOrderByOrderId(orderId);
  if (current && AWAITING_PAYMENT.includes(current.status)) throw new Error(`Could not save the payment for ${orderId}`);
  if (current && current.payment.razorpayPaymentId !== captured.id) {
    console.error(`⚠️ ${orderId} is ${current.status} but also received Razorpay payment ${captured.id}. It may need a refund.`);
    // Keep the money traceable without reopening the order
    if (!current.payment.razorpayPaymentId) await updateOrderStatusInDb(orderId, undefined, payment);
    await tellOwnerOnce(current, captured.id);
  } else if (current?.status === 'CANCELLED') {
    await tellOwnerOnce(current, captured.id);
  }
  return null;
};
