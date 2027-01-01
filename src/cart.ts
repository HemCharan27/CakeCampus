import { CakeItem, CartItem } from './types';
import { MAX_QTY } from './config';

export const MAX_LINES = 3;

const sameKeys = (a: string[] = [], b: string[] = []) => [...a].sort().join('\n') === [...b].sort().join('\n');

/** The cart with this line added. The same item with the same choices becomes one line. */
export const addLine = (cart: CartItem[], line: CartItem): { cart: CartItem[]; qty: number } | { error: string } => {
  const same = cart.find(l => l.cakeId === line.cakeId && l.weightKey === line.weightKey && l.flavourKey === line.flavourKey
    && sameKeys(l.toppingKeys, line.toppingKeys) && sameKeys(l.addOnKeys, line.addOnKeys));
  const qty = (same?.qty || 0) + line.qty;
  if (qty > MAX_QTY) return { error: `You can order up to ${MAX_QTY} of each item.` };
  if (same) return { cart: cart.map(l => l === same ? { ...line, id: same.id, qty, lineTotal: line.unitPrice * qty } : l), qty };
  if (cart.length >= MAX_LINES) return { error: `Your cart is full. One order can have up to ${MAX_LINES} different items.` };
  return { cart: [...cart, line], qty };
};

/** A saved line at today's price, marked if its price changed or it can't be ordered now. The server applies the same rules. */
export const checkLine = (line: CartItem, cakes: CakeItem[]): CartItem => {
  const cake = cakes.find(c => c._id === line.cakeId || c.id === line.cakeId);
  if (!cake || cake.isAvailable === false) return { ...line, unavailable: 'No longer available' };

  let missing = '';
  const find = <T extends { key: string }>(options: T[] | undefined, key: string): T | undefined => {
    const found = options?.find(o => o.key.trim().toLowerCase() === key.trim().toLowerCase());
    if (!found) missing ||= key;
    return found;
  };
  const sum = (options: { key: string; extra: number }[], keys: string[] = []) => keys.reduce((n, k) => n + (find(options, k)?.extra || 0), 0);
  const unitPrice = (find(cake.weights, line.weightKey)?.price || 0)
    + (cake.flavours?.length ? find(cake.flavours, line.flavourKey)?.extra || 0 : 0)
    + sum(cake.toppings, line.toppingKeys) + sum(cake.addOns, line.addOnKeys);
  if (missing) return { ...line, unavailable: `${missing} is no longer available` };

  return {
    ...line, cakeName: cake.name, image: cake.images[0] || line.image,
    unitPrice, lineTotal: unitPrice * line.qty,
    previousPrice: unitPrice === line.unitPrice ? undefined : line.unitPrice
  };
};
