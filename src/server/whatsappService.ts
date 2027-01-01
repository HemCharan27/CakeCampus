import { DateTime } from 'luxon';
import { OrderDocument } from './types.js';

// Both templates must be approved in WhatsApp Manager first; the README has their exact text.
const CUSTOMER_TEMPLATE = 'cakecampus_order_confirmed';
const ADMIN_TEMPLATE = 'cakecampus_new_order';

// WhatsApp rejects line breaks, tabs and long runs of spaces inside template values
const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 400) || 'None';

const sendTemplate = async (to: string, template: string, values: unknown[]): Promise<boolean> => {
  const { WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID } = process.env;
  const digits = to.replace(/\D/g, '');
  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID || !digits) {
    console.log(`[WhatsApp - not configured] Skipped ${template}`);
    return false;
  }
  try {
    const res = await fetch(`https://graph.facebook.com/v26.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: digits.length === 10 ? `91${digits}` : digits, // customers enter 10-digit Indian numbers
        type: 'template',
        template: {
          name: template,
          language: { code: 'en' },
          components: [{ type: 'body', parameters: values.map(v => ({ type: 'text', text: clean(v) })) }]
        }
      })
    });
    if (!res.ok) console.error(`Failed to send WhatsApp ${template}:`, res.status, await res.text());
    return res.ok;
  } catch (e: any) {
    console.error(`Failed to send WhatsApp ${template}:`, e?.message || e);
    return false;
  }
};

/** Tells the customer their order is confirmed, and the admin that there is a new paid order. Never throws. */
export const sendOrderConfirmedWhatsApp = async (order: OrderDocument): Promise<void> => {
  const { orderId, totalAmount, customer, items, pickupPoint } = order;
  const pickupDate = DateTime.fromJSDate(new Date(order.pickupDate), { zone: 'utc' }).toFormat('ccc, d LLL yyyy');
  const itemList = items.map(i =>
    `${i.qty} x ${i.cakeNameSnapshot} (${[i.weightKey, i.flavourKey, ...(i.toppingKeys || []), ...(i.addOnKeys || [])].join(', ')})`
  ).join('; ');

  await Promise.all([
    sendTemplate(customer.phone, CUSTOMER_TEMPLATE, [customer.name, orderId, totalAmount, pickupDate, pickupPoint]),
    sendTemplate(process.env.ADMIN_WHATSAPP_NUMBER || '', ADMIN_TEMPLATE, [
      orderId, totalAmount, `${customer.name}, ${customer.phone}, ${customer.rollNumber}`,
      itemList, order.cakeMessage, `${pickupDate} at ${pickupPoint}`, `${order.payment.utr || 'None'}${order.payment.late ? ' (after the 6 PM cutoff)' : ''}${order.payment.test ? ' (TEST, no real money)' : ''}`
    ])
  ]);
};
