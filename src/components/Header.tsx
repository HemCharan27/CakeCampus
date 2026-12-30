import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { ShoppingBag, MapPin, LogOut, PackageCheck, Info, MessageSquare, Shield, Search } from 'lucide-react';
import { ScreenType } from '../types';
import { orderDeadline } from '../config';

const NAV: [ScreenType, string][] = [['catalog', 'Menu'], ['track', 'My orders'], ['contact', 'Help']];

export const Header: React.FC = () => {
  const { currentScreen, setCurrentScreen, cart, itemsTotal, customerUser, selectedCollege, logoutCustomer, setIsAuthModalOpen, setAuthModalMode, customerOrders } = useApp();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // Keeps the countdown to 6 PM moving
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick(n => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);
  const { pickupDay, timeLeft } = orderDeadline();

  const menu: { icon: any; label: string; onClick: () => void }[] = [
    { icon: MapPin, label: 'Change campus', onClick: () => setCurrentScreen('college-select') },
    { icon: PackageCheck, label: `My orders (${customerOrders.length})`, onClick: () => setCurrentScreen('track') },
    { icon: Info, label: 'About', onClick: () => setCurrentScreen('about') },
    { icon: MessageSquare, label: 'Help and contact', onClick: () => setCurrentScreen('contact') },
    { icon: Shield, label: 'Admin', onClick: () => setCurrentScreen('admin') },
    { icon: LogOut, label: 'Sign out', onClick: logoutCustomer }
  ];

  // On phones the other screens have their own bar with a back button
  const isShopping = currentScreen === 'home' || currentScreen === 'catalog';

  return (
    <header className={`${isShopping ? '' : 'hidden md:block'} sticky top-0 z-40 bg-white border-b border-line`}>
      <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 md:h-20 flex items-center gap-2 md:gap-4">
        <button onClick={() => setCurrentScreen('home')} className="font-serif text-2xl md:text-3xl min-h-11">CakeCampus</button>
        <button onClick={() => setCurrentScreen('college-select')} className="hidden lg:block min-h-11 ml-4 text-left text-sm leading-snug">
          <span className="block font-semibold">Pickup {pickupDay}, {timeLeft} left to order</span>
          <span className="block text-muted">{selectedCollege?.pickupPoint || 'CakeCampus Point'}<span className="sr-only">, change campus</span></span>
        </button>

        <nav aria-label="Pages" className="hidden md:flex items-center gap-2 ml-auto">
          {NAV.map(([screen, label]) => (
            <button key={screen} onClick={() => setCurrentScreen(screen)} aria-current={currentScreen === screen ? 'page' : undefined}
              className={`min-h-11 px-3 font-medium whitespace-nowrap hover:text-berry ${currentScreen === screen ? 'text-berry' : ''}`}>{label}</button>
          ))}
        </nav>

        {currentScreen === 'home' && <button onClick={() => setCurrentScreen('catalog')} aria-label="Search the menu" className="icon-btn rounded-full! ml-auto md:ml-0"><Search className="w-5.5 h-5.5" /></button>}

        {customerUser ? (
          <div className={`relative ${currentScreen === 'home' ? '' : 'ml-auto'} md:ml-0`} onMouseLeave={() => setIsMenuOpen(false)} onKeyDown={e => e.key === 'Escape' && setIsMenuOpen(false)}>
            <button onClick={() => setIsMenuOpen(!isMenuOpen)} aria-expanded={isMenuOpen} aria-label="Your account" className="w-11 h-11 rounded-full bg-cream text-berry font-bold overflow-hidden flex items-center justify-center">
              {customerUser.avatarUrl ? <img src={customerUser.avatarUrl} alt="" className="w-full h-full object-cover" /> : customerUser.name.charAt(0).toUpperCase()}
            </button>
            {isMenuOpen && (
              <div className="absolute right-0 top-full pt-2 w-72 z-50 text-ink">
                <div className="panel p-2 shadow-xl">
                  <div className="px-3 py-2.5 mb-1 border-b border-line">
                    <p className="font-semibold truncate">{customerUser.name}</p>
                    <p className="text-sm text-muted truncate">{customerUser.email}</p>
                    {selectedCollege && <p className="text-sm text-muted truncate">{selectedCollege.name}</p>}
                  </div>
                  {menu.map(({ icon: Icon, label, onClick }) => (
                    <button key={label} onClick={() => { onClick(); setIsMenuOpen(false); }} className="w-full min-h-11 px-3 rounded-xl text-left hover:bg-blush flex items-center gap-3">
                      <Icon className="w-4 h-4 text-muted" />{label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <button onClick={() => { setAuthModalMode('login'); setIsAuthModalOpen(true); }} className="ml-auto md:ml-0 min-h-11 px-3 font-semibold underline underline-offset-4">Sign in</button>
        )}

        {/* Phones use CartBar and BottomNav */}
        <button onClick={() => setCurrentScreen('cart')} className="hidden md:inline-flex items-center gap-2 h-12 px-5 rounded-full bg-berry text-white font-semibold whitespace-nowrap hover:bg-berry-deep">
          <ShoppingBag className="w-5 h-5" />{cart.length ? `₹${itemsTotal}` : 'Cart'}{cart.length > 0 && <span className="sr-only"> in your cart</span>}
        </button>
      </div>
    </header>
  );
};
