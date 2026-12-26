import { DateTime } from 'luxon';
import { CakeDocument, CreateOrderRequest, OrderItemSnapshot } from './types.js';
import { getCakeById, getSettingValue } from './models.js';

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

/**
 * Why an existing order can't be paid for right now, or null if it can.
 * Unpaid orders close at the normal cutoff. Rejected ones stay open until pickup day,
 * because the customer may already have paid and only need to correct the proof.
 */
export const paymentClosedReason = (status: string, pickupDate: string | Date): string | null => {
  const pickupDay = new Date(pickupDate).toISOString().slice(0, 10);
  if (status === 'PAYMENT_PENDING') {
    return checkPickupCutoff(pickupDay).isValid ? null : 'The 6:00 PM cutoff for this pickup date has passed, so this order can no longer be paid for. Please place a new order.';
  }
  if (status === 'PAYMENT_REJECTED') {
    return pickupDay >= DateTime.now().setZone(IST_ZONE).toFormat('yyyy-MM-dd') ? null : 'The pickup date for this order has passed. Please contact us about your payment.';
  }
  return 'No payment is due for this order.';
};

/**
 * Server-side price calculation and option validation.
 * Prevents price tampering by resolving all prices from database snapshots.
 */
export const validateAndCalculateOrder = async (
  reqItems: CreateOrderRequest['items']
): Promise<PriceCalculationResult> => {
  if (!Array.isArray(reqItems) || reqItems.length === 0) {
    throw new Error('Order must contain at least 1 item.');
  }

  // Business Rule 6.1: Cart line items limit max 3 distinct items
  if (reqItems.length > 3) {
    throw new Error('Cart limit exceeded: maximum 3 distinct cake line items allowed per order.');
  }

  const calculatedItems: OrderItemSnapshot[] = [];
  let calculatedItemsTotal = 0;

  for (const item of reqItems) {
    if (!item.cakeId) throw new Error('Item missing cakeId.');
    if (!item.qty || item.qty < 1 || !Number.isInteger(item.qty)) {
      throw new Error(`Invalid quantity ${item.qty} for cake item.`);
    }

    const cake: CakeDocument | null = await getCakeById(item.cakeId);
    if (!cake || cake.isAvailable === false) {
      throw new Error(`Cake with ID "${item.cakeId}" was not found or is unavailable.`);
    }

    // A missing option is an error, not a fallback: silently swapping it would bake (and charge for) the wrong cake.
    const findOption = <T extends { key: string }>(options: T[] | undefined, key: string | undefined): T => {
      const wanted = String(key || '').trim().toLowerCase();
      const found = options?.find(o => o.key.trim().toLowerCase() === wanted);
      if (!found) throw new Error(`"${key || 'Option'}" is no longer available for ${cake.name}. Please remove it from your cart and add it again.`);
      return found;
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
    const toppings = (item.toppingKeys || []).map(key => findOption(cake.toppings, key));
    const validToppingKeys = toppings.map(t => t.key);
    const toppingsExtraSnapshot = toppings.reduce((sum, t) => sum + (t.extra || 0), 0);

    // 4. Validate Add-ons
    const addOns = (item.addOnKeys || []).map(key => findOption(cake.addOns, key));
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
