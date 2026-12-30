import React from 'react';
import { useApp } from '../../context/AppContext';
import { MapPin, Plus, Trash2 } from 'lucide-react';
import { PageHead } from '../common/PageHead';
import { Stepper } from '../common/Stepper';
import { orderDeadline } from '../../config';

export const CartScreen: React.FC = () => {
  const { cart, updateCartQty, removeFromCart, clearCart, itemsTotal, deliveryCharge, grandTotal, setCurrentScreen, selectedCollege } = useApp();
  const head = <PageHead title="Your cart" onBack={() => setCurrentScreen('catalog')} backLabel="Back to the menu">
    {cart.length > 0 && <button onClick={clearCart} className="min-h-11 px-2 -mr-2 font-semibold text-muted hover:text-ink">Clear cart</button>}
  </PageHead>;

  if (cart.length === 0) {
    return (
      <>
        {head}
        <div className="page py-20! text-center space-y-4">
          <p className="font-serif text-3xl">Your cart is empty</p>
          <p className="text-muted">{orderDeadline().text}.</p>
          <button onClick={() => setCurrentScreen('catalog')} className="btn-primary">See the menu</button>
        </div>
      </>
    );
  }

  return (
    <div className="min-h-dvh md:min-h-0 bg-blush md:bg-white">
      {head}
      <div className="max-w-7xl mx-auto px-3 sm:px-8 pt-3 pb-32 md:py-8 grid md:grid-cols-[1fr_20rem] lg:grid-cols-[1fr_24rem] gap-3 md:gap-8 items-start">
        <section className="panel p-4">
          <ul className="divide-y divide-line">
            {cart.map(item => (
              <li key={item.id} className="py-4 first:pt-0 flex gap-3">
                <img src={item.image} alt="" className="w-16 h-16 md:w-20 md:h-20 rounded-xl object-cover bg-blush shrink-0" />
                <div className="flex-1 min-w-0">
                  <h2 className="font-semibold leading-snug">{item.cakeName}</h2>
                  <p className="text-sm text-muted">{[item.weightKey, item.flavourKey, ...(item.toppingKeys || []), ...(item.addOnKeys || [])].join(', ')}</p>
                  <button aria-label={`Remove ${item.cakeName}`} onClick={() => removeFromCart(item.id)} className="min-h-11 -mb-2 text-sm text-muted hover:text-berry inline-flex items-center gap-1.5"><Trash2 className="w-4 h-4" />Remove</button>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Stepper qty={item.qty} label={item.cakeName} onChange={q => updateCartQty(item.id, q)} />
                  <span className="font-bold">₹{item.lineTotal}</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="border-t border-line pt-2 -mb-2 flex items-center justify-between gap-3">
            {cart.length < 3
              ? <button onClick={() => setCurrentScreen('catalog')} className="min-h-11 inline-flex items-center gap-1.5 font-semibold text-berry"><Plus className="w-5 h-5" />Add another item</button>
              : <span className="min-h-11 inline-flex items-center font-semibold">Your cart is full</span>}
            <span className="text-sm text-muted">{cart.length} of 3 items</span>
          </div>
        </section>

        <div className="space-y-3 md:sticky md:top-40 lg:top-28">
          <section className="panel p-4 flex gap-3">
            <MapPin className="w-5 h-5 text-berry shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold">Collect at {selectedCollege?.pickupPoint || 'CakeCampus Point'}</h2>
              <p className="text-sm text-muted">{selectedCollege?.name}. {orderDeadline().text}.</p>
            </div>
          </section>

          <section className="panel p-4">
            <h2 className="font-bold mb-3">Bill</h2>
            <dl className="space-y-2">
              <div className="flex justify-between"><dt className="text-muted">Items</dt><dd>₹{itemsTotal}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Campus delivery</dt><dd>₹{deliveryCharge}</dd></div>
              <div className="flex justify-between border-t border-line pt-3 font-bold text-lg"><dt>Total</dt><dd>₹{grandTotal}</dd></div>
            </dl>
          </section>

          <div className="action-bar"><button onClick={() => setCurrentScreen('checkout')} className="btn-primary w-full min-h-14! justify-between!"><span>₹{grandTotal}</span><span>Checkout</span></button></div>
        </div>
      </div>
    </div>
  );
};
