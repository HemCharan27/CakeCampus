import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { MapPin, Plus, Trash2 } from 'lucide-react';
import { PageHead } from '../common/PageHead';
import { Stepper } from '../common/Stepper';
import { keepFocus } from '../common/AddToCart';
import { OrderingPaused, TestPaymentNote } from '../common/PaymentNotes';
import { CHARGE_LABEL, formatPrice, MAX_QTY, orderDeadline } from '../../config';
import { CartItem } from '../../types';

/** What changed about a cart line since it was added, if anything */
export const LineChange: React.FC<{ item: CartItem }> = ({ item }) =>
  item.unavailable ? <p className="text-sm font-semibold text-red-900">{item.unavailable}. Remove it to continue.</p>
    : item.previousPrice !== undefined ? <p className="text-sm font-semibold text-amber-950">Price changed from {formatPrice(item.previousPrice)} to {formatPrice(item.unitPrice)}</p>
      : null;

export const CartScreen: React.FC = () => {
  const { cart, updateCartQty, removeFromCart, clearCart, restoreCart, itemsTotal, deliveryCharge, grandTotal, setCurrentScreen, selectedCollege, fetchCakes, payments, fetchConfig } = useApp();
  useEffect(() => { fetchCakes(); fetchConfig(); }, []); // so prices and availability are today’s
  const isBlocked = cart.some(item => item.unavailable);
  // One step back, for a slip of the thumb. Any other change to the cart ends the offer.
  const [undo, setUndo] = useState<{ text: string; cart: CartItem[] } | null>(null);
  const remove = (item: CartItem) => { setUndo({ text: `${item.cakeName} removed`, cart }); removeFromCart(item.id); };
  const undoBar = <div role="status">{undo && (
    <p className="mb-5 pl-5 pr-2 py-1 min-h-14 rounded-2xl glass flex items-center justify-between gap-3 text-left">
      {undo.text}<button onClick={() => { restoreCart(undo.cart); setUndo(null); }} className="min-h-11 px-3 font-bold text-berry">Undo</button>
    </p>
  )}</div>;
  const head = <PageHead title="Your cart" onBack={() => setCurrentScreen('catalog')} backLabel="Back to the menu">
    {cart.length > 0 && <button onClick={() => { setUndo({ text: 'Cart cleared', cart }); clearCart(); keepFocus(null); }} className="min-h-11 px-2 -mr-2 font-semibold text-muted hover:text-ink">Clear cart</button>}
  </PageHead>;

  if (cart.length === 0) {
    return (
      <>
        {head}
        <div className="max-w-md mx-auto px-5 pt-2">{undoBar}</div>
        <div className="panel max-w-xl mx-2.5 sm:mx-auto mt-4 mb-40 md:mb-16 px-5 py-14 text-center space-y-4">
          <p className="font-serif text-3xl">Your cart is empty</p>
          <p className="text-muted">{orderDeadline().text}.</p>
          <button onClick={() => setCurrentScreen('catalog')} className="btn-primary">See the menu</button>
        </div>
      </>
    );
  }

  return (
    <div className="min-h-dvh md:min-h-0">
      {head}
      <div className="max-w-7xl mx-auto px-2.5 sm:px-8 pt-2 pb-32 md:py-6 grid grid-cols-1 md:grid-cols-[1fr_20rem] lg:grid-cols-[1fr_24rem] gap-4 md:gap-8 items-start">
        <section>
          {undoBar}
          <ul className="space-y-4">
            {cart.map(item => (
              <li key={item.id} onClick={e => keepFocus(e.currentTarget)} className="panel tilt p-3.5 md:p-5 flex flex-wrap gap-4">
                <img src={item.image} alt="" className={`w-24 h-24 md:w-36 md:h-36 rounded-[1.25rem] object-cover bg-blush shrink-0 ${item.unavailable ? 'grayscale opacity-60' : ''}`} />
                <div className="flex-1 min-w-40">
                  <h2 className="font-serif text-xl md:text-2xl leading-tight">{item.cakeName}</h2>
                  <p className="text-sm text-muted">{[item.weightKey, item.flavourKey, ...(item.toppingKeys || []), ...(item.addOnKeys || [])].join(', ')}</p>
                  {!item.unavailable && <p className="font-bold text-lg mt-1">{formatPrice(item.lineTotal)}</p>}
                  <LineChange item={item} />
                  <div className="mt-2 flex flex-wrap items-center justify-between">
                    {!item.unavailable && <Stepper qty={item.qty} label={item.cakeName} onChange={q => { if (q < 1) return remove(item); setUndo(null); updateCartQty(item.id, q); }} />}
                    <button aria-label={`Remove ${item.cakeName}`} onClick={() => remove(item)} className="icon-btn ml-auto text-muted hover:text-berry"><Trash2 className="w-5 h-5" /></button>
                  </div>
                  {item.qty === MAX_QTY && !item.unavailable && <p className="text-sm text-muted mt-1">{MAX_QTY} is the most you can order of one item.</p>}
                </div>
              </li>
            ))}
          </ul>
          <div className="panel mt-4 px-5 py-2 flex items-center justify-between gap-3">
            {cart.length < 3
              ? <button onClick={() => setCurrentScreen('catalog')} className="min-h-11 inline-flex items-center gap-1.5 font-semibold text-berry"><Plus className="w-5 h-5" />Add another item</button>
              : <span className="min-h-11 inline-flex items-center font-semibold">Your cart is full</span>}
            <span className="text-sm text-muted">{cart.length} of 3 items</span>
          </div>
        </section>

        <div className="panel p-5 md:p-7 space-y-5 md:sticky md:top-28">
          <section className="flex gap-3 border-b border-berry/15 pb-5">
            <MapPin className="w-5 h-5 text-berry shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold">Collect at {selectedCollege.pickupPoint}</h2>
              <p className="text-sm text-muted">{selectedCollege.code}. {orderDeadline().text}.</p>
            </div>
          </section>

          <section>
            <h2 className="sr-only">Bill</h2>
            <dl className="space-y-2">
              <div className="flex justify-between"><dt className="text-muted">Items</dt><dd>{formatPrice(itemsTotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{CHARGE_LABEL}</dt><dd>{formatPrice(deliveryCharge)}</dd></div>
              <div className="flex justify-between border-t border-berry/15 pt-3 font-bold text-xl"><dt>Total</dt><dd>{formatPrice(grandTotal)}</dd></div>
            </dl>
          </section>

          {isBlocked && <p role="status" className="text-sm text-muted">Remove what is no longer available to check out.</p>}
          <TestPaymentNote />
          {payments === 'off' ? <OrderingPaused /> : <div className="action-bar"><button onClick={() => setCurrentScreen('checkout')} disabled={isBlocked} className="btn-primary w-full min-h-14! px-[24px]! flex-wrap justify-between!"><span>{formatPrice(grandTotal)}</span><span>Checkout</span></button></div>}
        </div>
      </div>
    </div>
  );
};
