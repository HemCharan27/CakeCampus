import React from 'react';
import { useApp } from '../context/AppContext';

/** Sits above the bottom navigation on phones while there is something in the cart. Computers show the total in the header. */
export const CartBar: React.FC = () => {
  const { cart, itemsTotal, currentScreen, setCurrentScreen } = useApp();
  if (!cart.length || !['home', 'catalog', 'track', 'about', 'contact'].includes(currentScreen)) return null;
  const count = cart.reduce((n, l) => n + l.qty, 0);
  return (
    <button onClick={() => setCurrentScreen('cart')} className="md:hidden fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 h-15 pl-6 pr-2 rounded-full bg-white border border-line shadow-[0_8px_30px_rgba(58,34,28,0.22)] flex items-center gap-3">
      <span className="flex-1 text-left"><strong className="text-lg">₹{itemsTotal}</strong> <span className="text-muted">for {count} item{count > 1 && 's'}</span></span>
      <span className="h-11 px-5 rounded-full bg-berry text-white font-semibold flex items-center">View cart</span>
    </button>
  );
};
