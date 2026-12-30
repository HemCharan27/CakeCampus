import React from 'react';
import { useApp } from '../context/AppContext';
import { Home, Cake, ShoppingBag, PackageCheck } from 'lucide-react';
import { ScreenType } from '../types';

const ITEMS: [ScreenType, any, string][] = [
  ['home', Home, 'Home'], ['catalog', Cake, 'Menu'], ['cart', ShoppingBag, 'Cart'], ['track', PackageCheck, 'Orders']
];

export const BottomNav: React.FC = () => {
  const { currentScreen, setCurrentScreen, cart } = useApp();
  // These screens keep their own main button at the bottom
  if (currentScreen === 'cake-detail' || currentScreen === 'checkout' || (currentScreen === 'cart' && cart.length > 0)) return null;
  const count = cart.reduce((n, l) => n + l.qty, 0);

  return (
    <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-line grid grid-cols-4 pb-[env(safe-area-inset-bottom)]">
      {ITEMS.map(([key, Icon, label]) => {
        const active = currentScreen === key;
        return (
          <button key={key} onClick={() => setCurrentScreen(key)} aria-current={active ? 'page' : undefined}
            className={`h-16 flex flex-col items-center justify-center gap-1 text-xs font-semibold border-t-3 ${active ? 'text-berry border-berry' : 'text-muted border-transparent'}`}>
            <span className="relative">
              <Icon className="w-6 h-6" />
              {key === 'cart' && count > 0 && <span className="absolute -top-1.5 -right-2.5 bg-berry text-white min-w-5 h-5 px-1 rounded-full flex items-center justify-center">{count}</span>}
            </span>
            {label}
          </button>
        );
      })}
    </nav>
  );
};
