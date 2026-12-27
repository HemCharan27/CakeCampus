import Razorpay from 'razorpay';
import { findOrderByOrderId, updateOrderStatusInDb } from './models.js';
import { OrderDocument, OrderStatus } from './types.js';

const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;

/** null until the keys are set; the site then uses the UPI QR + screenshot flow instead */
export const razorpay = RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET
  ? new Razorpay({ key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET })
  : null;
console.log(razorpay ? '💳 Razorpay configured.' : 'ℹ️ Razorpay keys not set. Using manual UPI verification.');

const AWAITING_PAYMENT: OrderStatus[] = ['PAYMENT_PENDING', 'PAYMENT_SUBMITTED', 'PAYMENT_REJECTED'];
const paise = (rupees: number) => Math.round(rupees * 100);

/** What the browser needs to open Razorpay for this order. One Razorpay order each, so it can't be paid twice. */
export const razorpayCheckout = async (order: OrderDocument): Promise<{ keyId: string; orderId: string } | undefined> => {
  if (!razorpay) return undefined;
  let id = order.payment.razorpayOrderId;
  if (!id) {
    id = (await razorpay.orders.create({ amount: paise(order.totalAmount), currency: 'INR', receipt: order.orderId })).id;
    await updateOrderStatusInDb(order.orderId, undefined, { razorpayOrderId: id });
  }
  return { keyId: RAZORPAY_KEY_ID!, orderId: id };
};

/**
 * Asks Razorpay whether the money arrived and, if so, marks our order as paid.
 * Returns the order only to the one caller that confirmed it, so messages go out once
 * even when the webhook and the customer's browser get here together.
 */
export const confirmRazorpayOrder = async (razorpayOrderId: string): Promise<OrderDocument | null> => {
  if (!razorpay) return null;
  const paidOrder = await razorpay.orders.fetch(razorpayOrderId);
  if (paidOrder.status !== 'paid') return null;

  const orderId = String(paidOrder.receipt || '');
  const order = await findOrderByOrderId(orderId);
  if (!order) {
    console.error(`⚠️ Razorpay order ${razorpayOrderId} was paid, but order "${orderId}" does not exist. Refund it from the Razorpay dashboard.`);
    return null;
  }
  if (paidOrder.currency !== 'INR' || paidOrder.amount_paid < paise(order.totalAmount)) {
    console.error(`⚠️ Razorpay order ${razorpayOrderId} does not cover the total of ${orderId}. Check it by hand.`);
    return null;
  }

  const { items } = await razorpay.orders.fetchPayments(razorpayOrderId);
  const captured = items.find(p => p.status === 'captured');
  if (!captured) throw new Error(`No captured payment on paid Razorpay order ${razorpayOrderId}`);
  const payment = {
    method: 'RAZORPAY' as const,
    razorpayPaymentId: captured.id,
    utr: captured.acquirer_data?.rrn || captured.id, // the bank reference for UPI
    verifiedAt: new Date().toISOString(),
    verifiedByAdminId: 'razorpay',
    rejectionReason: '',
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
  }
  return null;
};
