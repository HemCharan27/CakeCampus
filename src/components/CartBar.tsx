import React from 'react';
import { useApp } from '../context/AppContext';
import { formatPrice } from '../config';

/** Sits above the bottom navigation on phones while there is something in the cart. Computers show the total in the header. */
export const CartBar: React.FC = () => {
  const { cart, itemsTotal, currentScreen, setCurrentScreen } = useApp();
  if (!cart.length || !['home', 'catalog', 'track', 'about', 'contact'].includes(currentScreen)) return null;
  const count = cart.reduce((n, l) => n + l.qty, 0);
  return (
    <button onClick={() => setCurrentScreen('cart')} className="md:hidden short:static short:mx-4 short:mb-3 fixed inset-x-[16px] bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 min-h-15 pl-[24px] pr-[8px] rounded-[30px] bg-white border border-line shadow-[0_8px_30px_rgba(58,34,28,0.22)] flex items-center gap-3">
      <span className="flex-1 text-left"><strong key={itemsTotal} className="bump text-lg">{formatPrice(itemsTotal)}</strong> <span className="text-muted">for {count} item{count > 1 && 's'}</span></span>
      <span className="h-11 px-[20px] shrink-0 rounded-full bg-berry text-white font-semibold flex items-center">View cart</span>
    </button>
  );
};
