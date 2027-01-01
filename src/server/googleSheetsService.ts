import { DateTime } from 'luxon';
import { OrderDocument } from './types.js';

const WEBHOOK_URL = process.env.GOOGLE_SHEETS_WEBHOOK_URL;

const formatItemsSummary = (items: OrderDocument['items']): string => {
  return items.map(item => {
    const details = [
      item.weightKey,
      item.flavourKey,
      item.toppingKeys?.length ? `Toppings: ${item.toppingKeys.join(', ')}` : null,
      item.addOnKeys?.length ? `Add-ons: ${item.addOnKeys.join(', ')}` : null,
    ].filter(Boolean).join(' | ');
    return `• ${item.qty}x ${item.cakeNameSnapshot} (${details})`;
  }).join('\n');
};

// A cell starting with one of these would run as a formula; the leading ' makes the sheet show plain text
const cell = (text: string) => /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;

/**
 * Sends order data to a Google Apps Script Web App to append to a Google Sheet.
 * Call it once per order, because the sheet adds a new row every time.
 * This function will silently exit if GOOGLE_SHEETS_WEBHOOK_URL is not set in .env
 */
export const appendToGoogleSheet = async (order: OrderDocument): Promise<void> => {
  if (!WEBHOOK_URL) return;

  try {
    const pickupDateStr = typeof order.pickupDate === 'string' 
      ? order.pickupDate.split('T')[0] 
      : order.pickupDate.toISOString().split('T')[0];

    const payload = {
      orderId: order.orderId,
      date: DateTime.fromJSDate(new Date(order.createdAt), { zone: 'Asia/Kolkata' }).toFormat('yyyy-MM-dd HH:mm'), // India time
      status: order.status,
      customerName: cell(order.customer.name),
      phone: order.customer.phone,
      college: cell(order.customer.college || 'N/A'),
      items: formatItemsSummary(order.items),
      amount: order.totalAmount,
      pickupDate: pickupDateStr,
      utr: order.payment.utr || 'Pending'
    };

    // Time-limited so a slow sheet can't hold up the customer's checkout for long
    const res = await fetch(WEBHOOK_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    console.log(`✅ Pushed order ${order.orderId} to Google Sheets webhook`);
  } catch (error: any) {
    console.error(`⚠️ Could not add order ${order.orderId} to Google Sheets:`, error?.message);
  }
};
