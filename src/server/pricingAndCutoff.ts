import { DateTime } from 'luxon';
import { CreateOrderRequest, OrderDocument, OrderItemSnapshot, OrderStatus } from './types.js';
import { getCakeById, getSettingValue } from './models.js';
import { sanitize } from './validation.js';

export interface PriceCalculationResult {
  items: OrderItemSnapshot[];
  itemsTotal: number;
  deliveryCharge: number;
  totalAmount: number;
}

export interface CutoffCheckResult {
  isValid: boolean;
  cutoffIST: string;
  nowIST: string;
  reason?: string;
}

const IST_ZONE = 'Asia/Kolkata';
const MAX_QTY = 20; // per line
const MAX_DAYS_AHEAD = 30;

/** A problem with the order itself that the customer can fix. Anything else thrown here is a server fault. */
export class OrderError extends Error {
  constructor(message: string, readonly code?: 'ITEM_UNAVAILABLE') { super(message); }
}

const dayOf = (pickupDate: string | Date) => new Date(pickupDate).toISOString().slice(0, 10);

/**
 * Validates pre-order cutoff rule:
 * For pickup date D, order must be placed by (D - 1) at 18:00 (6:00 PM) IST.
 * If current time > cutoff, order is blocked with the exact message:
 * "Orders for this date close at 6:00 PM the previous day."
 */
export const checkPickupCutoff = (pickupDateStr: string): CutoffCheckResult => {
  if (!pickupDateStr || typeof pickupDateStr !== 'string' || !pickupDateStr.trim()) {
    return {
      isValid: false,
      cutoffIST: '',
      nowIST: DateTime.now().setZone(IST_ZONE).toFormat('yyyy-MM-dd HH:mm:ss'),
      reason: 'Delivery/Pickup Date is mandatory before checkout.'
    };
  }

  // Parse pickup date in IST
  const pickupDate = DateTime.fromISO(pickupDateStr.trim(), { zone: IST_ZONE }).startOf('day');
  if (!pickupDate.isValid) {
    return {
      isValid: false,
      cutoffIST: '',
      nowIST: DateTime.now().setZone(IST_ZONE).toFormat('yyyy-MM-dd HH:mm:ss'),
      reason: 'Invalid pickup date format. Expected YYYY-MM-DD.'
    };
  }

  const nowIST = DateTime.now().setZone(IST_ZONE);
  // Cutoff is (pickupDate - 1 day) at 18:00:00.000 IST
  const cutoffIST = pickupDate.minus({ days: 1 }).set({ hour: 18, minute: 0, second: 0, millisecond: 0 });

  if (nowIST > cutoffIST) {
    return {
      isValid: false,
      cutoffIST: cutoffIST.toISO() || '',
      nowIST: nowIST.toFormat('yyyy-MM-dd HH:mm:ss'),
      reason: 'Orders for this date close at 6:00 PM the previous day.'
    };
  }

  return {
    isValid: true,
    cutoffIST: cutoffIST.toISO() || '',
    nowIST: nowIST.toFormat('yyyy-MM-dd HH:mm:ss')
  };
};

/** New orders only: the pickup day must still be open and not too far away. Returns the problem, or null. */
export const pickupDateProblem = (day: string): string | null => {
  const cutoff = checkPickupCutoff(day);
  if (!cutoff.isValid) return cutoff.reason || 'Orders for this date close at 6:00 PM the previous day.';
  const last = DateTime.now().setZone(IST_ZONE).plus({ days: MAX_DAYS_AHEAD });
  return day > last.toFormat('yyyy-MM-dd') ? `Please choose a pickup date within the next ${MAX_DAYS_AHEAD} days.` : null;
};

/** When payment for this pickup day closes: 6 PM IST the day before */
export const cutoffTime = (pickupDate: string | Date): number =>
  DateTime.fromISO(dayOf(pickupDate), { zone: IST_ZONE }).minus({ days: 1 }).set({ hour: 18 }).toMillis();

/** Why an existing order can't be paid now, or null if it can. Orders with UPI details from before are settled by hand. */
export const paymentClosedReason = ({ status, pickupDate, payment }: OrderDocument): string | null => {
  const closed: Partial<Record<OrderStatus, string>> = {
    CANCELLED: payment.verificationStatus === 'VERIFIED'
      ? 'This order was cancelled, but your payment reached us. Please contact us about your money.'
      : 'This order was cancelled. If you have already paid, please contact us.',
    PAYMENT_SUBMITTED: 'We’re checking the payment you sent us. Please don’t pay again. Contact us if you have a question.',
    PAYMENT_REJECTED: 'We couldn’t confirm your payment. Please don’t pay again. Contact us and we’ll sort it out.'
  };
  if (status !== 'PAYMENT_PENDING') return closed[status] || 'No payment is due for this order.';
  return Date.now() <= cutoffTime(pickupDate) ? null : 'Ordering for this day has closed. If you have already paid, please contact us.';
};

/**
 * Server-side price calculation and option validation.
 * Prevents price tampering by resolving all prices from database snapshots.
 */
export const validateAndCalculateOrder = async (
  reqItems: CreateOrderRequest['items']
): Promise<PriceCalculationResult> => {
  if (!Array.isArray(reqItems) || reqItems.length === 0) {
    throw new OrderError('Order must contain at least 1 item.');
  }

  // Business Rule 6.1: Cart line items limit max 3 distinct items
  if (reqItems.length > 3) {
    throw new OrderError('The limit is 3 different items per order.');
  }

  // Name every missing cake at once, so the customer fixes the cart in one go
  const cakes = await Promise.all(reqItems.map(item => getCakeById(String(item?.cakeId || ''))));
  const gone = reqItems.flatMap((item, i) => !cakes[i] || cakes[i].isAvailable === false
    ? [cakes[i]?.name || sanitize(item?.cakeName).slice(0, 100) || 'An item in your cart'] : []);
  if (gone.length) {
    throw new OrderError(`${[...new Set(gone)].join(' and ')} ${gone.length > 1 ? 'are' : 'is'} no longer available. Please remove ${gone.length > 1 ? 'them' : 'it'} from your cart.`, 'ITEM_UNAVAILABLE');
  }

  const calculatedItems: OrderItemSnapshot[] = [];
  let calculatedItemsTotal = 0;

  for (const [i, item] of reqItems.entries()) {
    const cake = cakes[i]!;
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > MAX_QTY) {
      throw new OrderError(`Please choose between 1 and ${MAX_QTY} of ${cake.name}.`);
    }

    // A missing option is an error, not a fallback: silently swapping it would bake (and charge for) the wrong cake.
    const findOption = <T extends { key: string }>(options: T[] | undefined, key: string | undefined): T => {
      const wanted = String(key || '').trim().toLowerCase();
      const found = options?.find(o => o.key.trim().toLowerCase() === wanted);
      if (!found) throw new OrderError(`"${key || 'Option'}" is no longer available for ${cake.name}. Please remove it from your cart and add it again.`, 'ITEM_UNAVAILABLE');
      return found;
    };

    // Each option once: a repeat would be charged again, and a huge list would fill the database
    const findOptions = <T extends { key: string }>(options: T[] | undefined, keys: unknown): T[] => {
      const list = keys || [];
      if (!Array.isArray(list) || new Set(list.map(key => String(key).trim().toLowerCase())).size !== list.length) {
        throw new OrderError(`Please choose the toppings and add-ons for ${cake.name} again.`);
      }
      return list.map(key => findOption(options, key));
    };

    // 1. Validate Weight
    const weightObj = findOption(cake.weights, item.weightKey);
    const weightKey = weightObj.key;
    const weightPriceSnapshot = weightObj.price;

    // 2. Validate Flavour (items without flavour options are sold as "Original")
    const flavourObj = cake.flavours?.length ? findOption(cake.flavours, item.flavourKey) : { key: 'Original', extra: 0 };
    const flavourKey = flavourObj.key;
    const flavourExtraSnapshot = flavourObj.extra || 0;

    // 3. Validate Toppings
    const toppings = findOptions(cake.toppings, item.toppingKeys);
    const validToppingKeys = toppings.map(t => t.key);
    const toppingsExtraSnapshot = toppings.reduce((sum, t) => sum + (t.extra || 0), 0);

    // 4. Validate Add-ons
    const addOns = findOptions(cake.addOns, item.addOnKeys);
    const validAddOnKeys = addOns.map(a => a.key);
    const addOnsExtraSnapshot = addOns.reduce((sum, a) => sum + (a.extra || 0), 0);

    // Unit Price = weight + flavour extra + toppings extra + add-ons extra
    const unitPrice = weightPriceSnapshot + flavourExtraSnapshot + toppingsExtraSnapshot + addOnsExtraSnapshot;
    const lineTotal = unitPrice * item.qty;

    calculatedItemsTotal += lineTotal;

    calculatedItems.push({
      cakeId: String(cake._id || cake.id || item.cakeId),
      cakeNameSnapshot: cake.name,
      image: cake.images?.[0] || '',
      weightKey,
      weightPriceSnapshot,
      flavourKey,
      flavourExtraSnapshot,
      toppingKeys: validToppingKeys,
      toppingsExtraSnapshot,
      addOnKeys: validAddOnKeys,
      addOnsExtraSnapshot,
      unitPrice,
      qty: item.qty,
      lineTotal
    });
  }

  const deliveryCharge = await getSettingValue('DELIVERY_CHARGE', 50);
  const totalAmount = calculatedItemsTotal + deliveryCharge;

  return {
    items: calculatedItems,
    itemsTotal: calculatedItemsTotal,
    deliveryCharge,
    totalAmount
  };
};
