import { Resend } from 'resend';
import { OrderDocument } from './types.js';
import { withTimeout } from './withTimeout.js';

let resend: Resend | null = null;

if (process.env.RESEND_API_KEY) {
  resend = new Resend(process.env.RESEND_API_KEY);
  console.log('📧 Resend email service configured.');
} else {
  console.log('ℹ️ RESEND_API_KEY not set. No emails will be sent.');
}

const fromAddr = () => process.env.MAIL_FROM || 'CakeCampus <onboarding@resend.dev>';
const adminAddr = () => process.env.OWNER_EMAIL || process.env.ADMIN_EMAIL || 'cakecampuss@gmail.com';
const siteUrl = () => (process.env.FRONTEND_URL || process.env.APP_URL || 'https://cake-campus.vercel.app').trim().replace(/\/$/, '');

// Every value put into an email goes through this, so nothing a customer types can become a link or a picture
export const esc = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const sendMail = async (to: string, subject: string, html: string): Promise<boolean> => {
  if (!resend) {
    console.log(`[Email not configured] Not sent: ${subject}`);
    return false;
  }
  try {
    const { error } = await withTimeout(resend.emails.send({ from: fromAddr(), to, subject, html }));
    if (error) {
      console.error(`Failed to send email "${subject}":`, error.message);
      return false;
    }
    console.log(`✉️ Email sent: ${subject}`);
    return true;
  } catch (e: any) {
    console.error(`Failed to send email "${subject}":`, e?.message || e);
    return false;
  }
};

const formatItemsHtml = (order: OrderDocument): string => {
  return order.items.map(item => `
    <tr style="border-bottom: 1px solid #eee;">
      <td style="padding: 10px 0;">
        <strong>${esc(item.cakeNameSnapshot)}</strong> x ${esc(item.qty)}<br/>
        <span style="font-size: 12px; color: #666;">
          Weight: ${esc(item.weightKey)} | Flavour: ${esc(item.flavourKey)}
          ${item.toppingKeys?.length ? `<br/>Toppings: ${esc(item.toppingKeys.join(', '))}` : ''}
          ${item.addOnKeys?.length ? `<br/>Add-ons: ${esc(item.addOnKeys.join(', '))}` : ''}
        </span>
      </td>
      <td style="padding: 10px 0; text-align: right; font-weight: bold;">₹${item.lineTotal}</td>
    </tr>
  `).join('');
};

const getPickupDate = (order: OrderDocument): string =>
  typeof order.pickupDate === 'string' ? order.pickupDate.split('T')[0] : order.pickupDate.toISOString().split('T')[0];

/** The receipt for a verified payment, to the customer, the owner or both. Callers make sure it goes out once. */
export const sendPaymentConfirmationEmails = async (
  order: OrderDocument, toCustomer = true, toAdmin = true
): Promise<{ customerSent: boolean; adminSent: boolean }> => {
  const pickupDate = getPickupDate(order);
  const itemsTableHtml = formatItemsHtml(order);
  const collegeName = order.college || order.customer.college || 'Campus';
  const pickupPoint = order.pickupPoint || 'CakeCampus Point';
  const test = order.payment.test ? '<p style="background: #FEF3C7; padding: 12px;"><strong>This is a test payment.</strong> No real money was paid and no cake will be made.</p>' : '';
  const tag = order.payment.test ? '[TEST] ' : '';

  const customerHtml = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #2A050F; background: #FAF7F5; padding: 24px; border-radius: 12px; border: 1px solid #F3EAE3;">
      <div style="text-align: center; margin-bottom: 20px;">
        <h1 style="color: #E11D48; margin-bottom: 4px; font-size: 26px;">🎂 CakeCampus</h1>
        <p style="margin: 0; color: #666; font-size: 14px;">Campus Pre-Order Confirmation &amp; Receipt</p>
      </div>
      <div style="background: #ffffff; padding: 24px; border-radius: 12px; border: 1px solid #eee; margin-bottom: 20px; box-shadow: 0 2px 4px rgba(0,0,0,0.02);">
        ${test}
        <div style="text-align: center; margin-bottom: 16px;">
          <span style="background: #ECFDF5; color: #059669; font-weight: bold; font-size: 14px; padding: 6px 16px; border-radius: 20px; border: 1px solid #A7F3D0; display: inline-block;">
            ✓ Order Placed &amp; Payment Verified
          </span>
        </div>
        <h2 style="color: #2A050F; margin-top: 10px; font-size: 18px;">Hi ${esc(order.customer.name)},</h2>
        <p style="color: #555; line-height: 1.5; font-size: 14px;">Your cake pre-order <strong style="color: #E11D48;">#${order.orderId}</strong> has been successfully placed and verified. Here are your complete order details:</p>
        
        <div style="background: #FFF1F2; padding: 16px; border-radius: 8px; border: 1px solid #FECDD3; margin: 16px 0;">
          <table style="width: 100%; font-size: 13px; color: #333;">
            <tr><td style="padding: 4px 0; font-weight: bold; width: 40%;">Order ID:</td><td style="padding: 4px 0; color: #E11D48; font-weight: bold; font-size: 15px;">#${order.orderId}</td></tr>
            <tr><td style="padding: 4px 0; font-weight: bold;">College / Campus:</td><td style="padding: 4px 0;">${esc(collegeName)}</td></tr>
            <tr><td style="padding: 4px 0; font-weight: bold;">Pickup Location:</td><td style="padding: 4px 0;"><strong>${esc(pickupPoint)}</strong></td></tr>
            <tr><td style="padding: 4px 0; font-weight: bold;">Pickup Date:</td><td style="padding: 4px 0; font-weight: bold; color: #059669;">${pickupDate}</td></tr>
            <tr><td style="padding: 4px 0; font-weight: bold;">Student Roll No:</td><td style="padding: 4px 0;">${esc(order.customer.rollNumber)}</td></tr>
            <tr><td style="padding: 4px 0; font-weight: bold;">Student Phone:</td><td style="padding: 4px 0;">${esc(order.customer.phone)}</td></tr>
            ${order.payment.utr ? `<tr><td style="padding: 4px 0; font-weight: bold;">Payment reference:</td><td style="padding: 4px 0; font-family: monospace;">${esc(order.payment.utr)}</td></tr>` : ''}
          </table>
        </div>

        ${order.cakeMessage ? `
          <div style="background: #FAF5FF; padding: 12px 16px; border-radius: 8px; border: 1px solid #E9D5FF; margin: 12px 0; font-size: 13px;">
            <strong style="color: #7E22CE;">Message on Cake:</strong> <em>"${esc(order.cakeMessage)}"</em>
          </div>
        ` : ''}

        <h3 style="border-bottom: 2px solid #F3EAE3; padding-bottom: 8px; margin-top: 20px; font-size: 15px; color: #2A050F;">Customized Item Details</h3>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 13px;">
          ${itemsTableHtml}
          <tr><td style="padding: 8px 0; color: #666;">Items Subtotal</td><td style="padding: 8px 0; text-align: right; font-weight: bold;">₹${order.itemsTotal}</td></tr>
          <tr><td style="padding: 6px 0; color: #666;">Campus handling charge</td><td style="padding: 6px 0; text-align: right; font-weight: bold;">₹${order.deliveryCharge}</td></tr>
          <tr style="border-top: 2px solid #E11D48; font-size: 16px;">
            <td style="padding: 12px 0; font-weight: bold; color: #2A050F;">Total Paid</td>
            <td style="padding: 12px 0; text-align: right; font-weight: bold; color: #E11D48;">₹${order.totalAmount}</td>
          </tr>
        </table>

        <div style="background: #F0FDF4; padding: 14px; border-radius: 8px; border: 1px solid #BBF7D0; font-size: 13px; color: #166534; line-height: 1.5;">
          <strong>Pickup Instructions:</strong><br/>
          Present your Order ID <strong>#${order.orderId}</strong> or student ID at <strong>${esc(pickupPoint)}</strong> on <strong>${pickupDate}</strong> to collect your fresh cake.
        </div>
      </div>
      <p style="text-align: center; font-size: 12px; color: #888;">CakeCampus • Fresh On-Campus Bakery Pre-Orders</p>
    </div>`;

  const adminHtml = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #111; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
      <h2 style="color: #E11D48;">🎂 Order Confirmed: #${order.orderId}</h2>
      ${test}
      <p><strong>Total Amount:</strong> ₹${order.totalAmount} (Paid)</p>
      ${order.payment.late ? '<p><strong>Paid after the 6 PM cutoff.</strong> Check whether you can still make it in time.</p>' : ''}
      <p><strong>Payment reference:</strong> ${esc(order.payment.utr || 'N/A')}</p>
      <p><strong>Campus / Pickup:</strong> ${esc(collegeName)} - ${esc(pickupPoint)} on ${pickupDate}</p>
      <h3>Customer Information</h3>
      <ul>
        <li><strong>Name:</strong> ${esc(order.customer.name)}</li>
        <li><strong>Roll Number:</strong> ${esc(order.customer.rollNumber)}</li>
        <li><strong>Phone:</strong> ${esc(order.customer.phone)}</li>
        <li><strong>Email:</strong> ${esc(order.customer.email)}</li>
        <li><strong>Message on Cake:</strong> ${esc(order.cakeMessage || 'None')}</li>
      </ul>
      <h3>Items</h3>
      <table style="width: 100%; border-collapse: collapse;">${itemsTableHtml}</table>
    </div>`;

  const [customerSent, adminSent] = await Promise.all([
    toCustomer && sendMail(order.customer.email, `${tag}🎉 Order Confirmed #${order.orderId} - CakeCampus (${pickupDate})`, customerHtml),
    toAdmin && sendMail(adminAddr(), `${tag}${order.payment.late ? '[AFTER 6 PM CUTOFF] ' : ''}[Verified Order] #${order.orderId} - ₹${order.totalAmount} by ${order.customer.name}`, adminHtml)
  ]);
  return { customerSent, adminSent };
};

const note = (title: string, lines: string[], link: string, linkText: string) => `
  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #2A050F; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
    <h2 style="color: #E11D48; margin-top: 0;">${esc(title)}</h2>
    ${lines.map(line => `<p style="line-height: 1.5;">${esc(line)}</p>`).join('')}
    <p><a href="${esc(link)}" style="color: #E11D48; font-weight: bold;">${esc(linkText)}</a></p>
  </div>`;

const describe = (order: OrderDocument): string[] => [
  `Order ${order.orderId}, ₹${order.totalAmount}, pickup on ${getPickupDate(order)}`,
  `${order.customer.name}, ${order.customer.rollNumber}, ${order.customer.phone}`
];

/** Tells the owner that money arrived for an order that isn't waiting for it any more */
export const sendRefundNotice = (orderId: string, paymentId: string, order?: OrderDocument | null): Promise<boolean> =>
  sendMail(adminAddr(), `${order?.payment.test ? '[TEST] ' : ''}A refund may be needed: ${orderId}`, note('Money arrived for an order that is not waiting for it', [
    ...(order ? describe(order) : [`Order ${orderId} was not found. It may have been deleted.`]),
    order?.status === 'CANCELLED' ? 'This order is cancelled.' : 'This order may have been paid twice, or the amount was not right.',
    `Razorpay payment: ${paymentId}. Check it in the Razorpay dashboard and refund it if needed.`
  ], `${siteUrl()}/admin`, 'Open the admin page'));

/** Tells the customer that their payment could not be confirmed */
export const sendRejectionEmail = (order: OrderDocument): Promise<boolean> =>
  sendMail(order.customer.email, `We couldn't confirm your payment for order ${order.orderId}`, note(`We couldn't confirm your payment`, [
    `Hi ${order.customer.name},`,
    `We checked the payment details for order ${order.orderId} (₹${order.totalAmount}) and couldn't confirm them.`,
    `Reason: ${order.payment.rejectionReason || 'Payment could not be verified.'}`,
    'If the money has left your account, please do not pay again. Contact us and we will sort it out.'
  ], siteUrl(), 'Open CakeCampus'));
