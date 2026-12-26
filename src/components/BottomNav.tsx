import React from 'react';
import { useApp } from '../context/AppContext';
import { Home, Cake, ShoppingBag, PackageCheck } from 'lucide-react';
import { ScreenType } from '../types';

export const BottomNav: React.FC = () => {
  const { currentScreen, setCurrentScreen, cart } = useApp();

  const items: Array<{ key: ScreenType; icon: any; label: string; badge?: number }> = [
    { key: 'home',    icon: Home,         label: 'Home' },
    { key: 'catalog', icon: Cake,         label: 'Menu' },
    { key: 'cart',    icon: ShoppingBag,  label: 'Cart',   badge: cart.length },
    { key: 'track',   icon: PackageCheck, label: 'Orders' },
  ];

  return (
    <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white border-t border-line grid grid-cols-4 pb-[env(safe-area-inset-bottom)]">
      {items.map(({ key, icon: Icon, label, badge }) => {
        const active = currentScreen === key || (key === 'catalog' && currentScreen === 'cake-detail');
        return (
          <button
            key={key}
            onClick={() => setCurrentScreen(key)}
            aria-current={active ? 'page' : undefined}
            className={`flex flex-col items-center gap-1 pt-2.5 pb-2 text-xs font-semibold ${active ? 'text-berry' : 'text-muted'}`}
          >
            <span className="relative">
              <Icon className="w-6 h-6" />
              {!!badge && (
                <span className="absolute -top-1.5 -right-2.5 bg-berry text-white text-xs w-5 h-5 rounded-full flex items-center justify-center">{badge}</span>
              )}
            </span>
            {label}
          </button>
        );
      })}
    </nav>
  );
};
