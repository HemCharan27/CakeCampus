// Run with: npx tsx src/cart.test.ts
import assert from 'node:assert/strict';
import { addLine, checkLine } from './cart';
import { formatApiError, formatPrice, normalizePhone } from './config';
import { CakeItem, CartItem } from './types';

const cake = { id: 'a', name: 'Truffle', images: ['new.jpg'], isAvailable: true, weights: [{ key: '1kg', price: 500 }], flavours: [{ key: 'Dark', extra: 50 }], toppings: [{ key: 'Oreo', extra: 30 }], addOns: [] } as unknown as CakeItem;
const line = { id: 'l1', cakeId: 'a', cakeName: 'Truffle', image: '', weightKey: '1kg', flavourKey: 'Dark', toppingKeys: ['Oreo'], addOnKeys: [], unitPrice: 580, qty: 2, lineTotal: 1160 } as unknown as CartItem;

const ok = checkLine(line, [cake]);
assert.deepEqual([ok.lineTotal, ok.previousPrice, ok.unavailable], [1160, undefined, undefined]);
const dearer = checkLine({ ...line, unitPrice: 480 }, [cake]);
assert.deepEqual([dearer.unitPrice, dearer.lineTotal, dearer.previousPrice], [580, 1160, 480]);
assert.equal(checkLine(line, []).unavailable, 'No longer available');
assert.equal(checkLine(line, [{ ...cake, isAvailable: false }]).unavailable, 'No longer available');
assert.equal(checkLine({ ...line, weightKey: '2kg' }, [cake]).unavailable, '2kg is no longer available');

const merged = addLine([line], { ...line, id: 'l2', qty: 3 });
assert.ok('cart' in merged && merged.cart.length === 1 && merged.cart[0].qty === 5 && merged.cart[0].id === 'l1');
assert.ok('error' in addLine([line], { ...line, qty: 19 }));
const three = ['x', 'y', 'z'].map(cakeId => ({ ...line, cakeId }));
assert.ok('error' in addLine(three, line));

for (const typed of ['9876543210', '+91 98765 43210', '098765-43210', '919876543210']) assert.equal(normalizePhone(typed), '9876543210', typed);
for (const typed of ['', '98765', '1234567890', '98765432101', '+1 9876543210']) assert.equal(normalizePhone(typed), null, typed);
assert.equal(normalizePhone('9198765432'), '9198765432');

assert.equal(formatPrice(301350), '₹3,01,350');
assert.match(formatApiError(new TypeError('Failed to fetch')), /^We couldn’t reach/);
assert.match(formatApiError(new SyntaxError('Unexpected token <')), /^We couldn’t reach/);
assert.equal(formatApiError(new Error('Choose a date.')), 'Choose a date.');
console.log('cart and config checks passed');
