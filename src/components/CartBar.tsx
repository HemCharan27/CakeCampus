import React from 'react';
import { useApp } from '../context/AppContext';
import { ChevronRight, ShoppingBag } from 'lucide-react';

/** Sits above the bottom navigation on phones while there is something in the cart. Computers show the total in the header. */
export const CartBar: React.FC = () => {
  const { cart, itemsTotal, currentScreen, setCurrentScreen } = useApp();
  if (!cart.length || !['home', 'catalog', 'track', 'about', 'contact'].includes(currentScreen)) return null;
  const count = cart.reduce((n, l) => n + l.qty, 0);
  return (
    <button onClick={() => setCurrentScreen('cart')} className="md:hidden fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 h-14 px-4 rounded-2xl bg-ink text-white flex items-center gap-3 shadow-xl">
      <ShoppingBag className="w-5 h-5" />
      <span className="flex-1 text-left font-bold">₹{itemsTotal} <span className="font-normal text-white/80">for {count} item{count > 1 && 's'}</span></span>
      <span className="font-bold flex items-center gap-1">View cart <ChevronRight className="w-5 h-5" /></span>
    </button>
  );
};
