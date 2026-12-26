import React from 'react';
import { useApp } from '../../context/AppContext';
import { Trash2, Plus, Minus, ArrowRight } from 'lucide-react';

export const CartScreen: React.FC = () => {
  const { cart, updateCartQty, removeFromCart, clearCart, itemsTotal, deliveryCharge, grandTotal, setCurrentScreen, selectedCollege } = useApp();

  if (cart.length === 0) {
    return (
      <div className="page py-24! text-center space-y-6">
        <h1 className="page-title">Your cart is empty</h1>
        <p className="text-lg text-muted">Pick a cake and make it yours.</p>
        <button onClick={() => setCurrentScreen('catalog')} className="btn-primary">See the menu</button>
      </div>
    );
  }

  return (
    <div className="page">
      <h1 className="page-title mb-8">Your cart</h1>

      <div className="grid lg:grid-cols-[1fr_22rem] gap-10 lg:gap-14 items-start">
        <div>
          <ul className="divide-y divide-line border-y border-line">
            {cart.map(item => (
              <li key={item.id} className="py-6 flex gap-4 sm:gap-6">
                <img src={item.image} alt="" className="w-24 h-24 sm:w-32 sm:h-32 rounded-xl object-cover bg-blush shrink-0" />
                <div className="flex-1 min-w-0 flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                    <h2 className="font-serif text-xl sm:text-2xl leading-snug">{item.cakeName}</h2>
                    <span className="font-semibold text-lg">₹{item.lineTotal}</span>
                  </div>
                  <p className="text-muted">{[item.weightKey, item.flavourKey, ...(item.toppingKeys || []), ...(item.addOnKeys || [])].join(', ')}</p>
                  <div className="flex items-center justify-between mt-auto">
                    <div className="flex items-center border border-ink/20 rounded-full p-0.5">
                      <button aria-label={`One fewer ${item.cakeName}`} onClick={() => updateCartQty(item.id, item.qty - 1)} className="w-10 h-10 rounded-full hover:bg-blush flex items-center justify-center"><Minus className="w-4 h-4" /></button>
                      <span className="w-7 text-center font-semibold">{item.qty}</span>
                      <button aria-label={`One more ${item.cakeName}`} onClick={() => updateCartQty(item.id, item.qty + 1)} className="w-10 h-10 rounded-full hover:bg-blush flex items-center justify-center"><Plus className="w-4 h-4" /></button>
                    </div>
                    <button aria-label={`Remove ${item.cakeName}`} onClick={() => removeFromCart(item.id)} className="w-11 h-11 rounded-full text-muted hover:text-berry hover:bg-blush flex items-center justify-center"><Trash2 className="w-5 h-5" /></button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between pt-5">
            <button onClick={() => setCurrentScreen('catalog')} className="font-semibold text-berry hover:underline underline-offset-4">Add another item</button>
            <button onClick={clearCart} className="text-muted hover:text-ink hover:underline underline-offset-4">Clear cart</button>
          </div>
        </div>

        <aside className="bg-blush rounded-2xl p-6 sm:p-7 space-y-5 lg:sticky lg:top-36">
          <dl className="space-y-3">
            <div className="flex justify-between"><dt className="text-muted">Items</dt><dd>₹{itemsTotal}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Campus delivery</dt><dd>₹{deliveryCharge}</dd></div>
            <div className="flex justify-between items-baseline border-t border-ink/15 pt-4 font-semibold"><dt className="text-lg">Total</dt><dd className="text-3xl">₹{grandTotal}</dd></div>
          </dl>
          <button onClick={() => setCurrentScreen('checkout')} className="btn-primary w-full min-h-14!">Checkout <ArrowRight className="w-5 h-5" /></button>
          <p className="text-muted">Collect at {selectedCollege?.pickupPoint || 'CakeCampus Point'}. Order by 6 PM the day before pickup. {cart.length} of 3 items used.</p>
        </aside>
      </div>
    </div>
  );
};
