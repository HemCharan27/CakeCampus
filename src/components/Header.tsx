import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { ShoppingBag, MapPin, LogOut, PackageCheck, ChevronDown, Info, MessageSquare, Shield, Search, Clock } from 'lucide-react';
import { ScreenType } from '../types';
import { orderDeadline } from '../config';

const NAV: [ScreenType, string][] = [['catalog', 'Menu'], ['track', 'My orders'], ['contact', 'Help']];

export const Header: React.FC = () => {
  const { currentScreen, setCurrentScreen, cart, itemsTotal, customerUser, selectedCollege, logoutCustomer, setIsAuthModalOpen, setAuthModalMode, customerOrders, searchQuery, setSearchQuery } = useApp();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // Keeps the countdown to 6 PM moving
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick(n => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);
  const { pickupDay, timeLeft } = orderDeadline();

  const search = (query: string) => {
    setSearchQuery(query);
    if (currentScreen !== 'catalog') setCurrentScreen('catalog');
  };

  const menu: { icon: any; label: string; onClick: () => void }[] = [
    { icon: MapPin, label: 'Change campus', onClick: () => setCurrentScreen('college-select') },
    { icon: PackageCheck, label: `My orders (${customerOrders.length})`, onClick: () => setCurrentScreen('track') },
    { icon: Info, label: 'About', onClick: () => setCurrentScreen('about') },
    { icon: MessageSquare, label: 'Help and contact', onClick: () => setCurrentScreen('contact') },
    { icon: Shield, label: 'Admin', onClick: () => setCurrentScreen('admin') },
    { icon: LogOut, label: 'Sign out', onClick: logoutCustomer }
  ];

  // On phones only the shopping screens show it, and only the search box stays while scrolling (-top-16 hides the first row)
  const isShopping = currentScreen === 'home' || currentScreen === 'catalog';

  return (
    <header className={`${isShopping ? '' : 'hidden md:block'} sticky -top-16 md:top-0 z-40 bg-berry text-white`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-8 grid grid-cols-[1fr_auto] md:flex md:flex-wrap lg:flex-nowrap items-center gap-x-3 lg:gap-x-5 lg:h-20">
        <button onClick={() => setCurrentScreen('home')} className="hidden md:block font-serif text-2xl lg:text-3xl">CakeCampus</button>

        <div className="h-16 flex items-center gap-3 min-w-0">
          <button onClick={() => setCurrentScreen('college-select')} className="min-w-0 min-h-11 text-left md:max-w-40 lg:max-w-52">
            <span className="block text-lg md:text-base font-bold leading-tight">Pickup {pickupDay}</span>
            <span className="flex items-center gap-1 text-sm">
              <span className="truncate">{selectedCollege?.pickupPoint || 'CakeCampus Point'}</span>
              <ChevronDown className="w-4 h-4 shrink-0" /><span className="sr-only">, change campus</span>
            </span>
          </button>
          <span className="ml-auto shrink-0 bg-cream text-ink rounded-lg px-2.5 py-1.5 text-sm font-bold inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-berry" /><span className="sr-only">Orders close in </span>{timeLeft} left
          </span>
        </div>

        {/* On tablets, starts a second row for the search box and page links */}
        <span className="hidden md:block lg:hidden order-1 basis-full" />

        <label className="relative block col-span-2 row-start-2 pb-3 md:order-2 md:flex-1 md:min-w-0 lg:order-none lg:pb-0">
          <span className="sr-only">Search the menu</span>
          <Search className="w-5 h-5 text-muted absolute left-4 top-3.5" />
          <input type="search" placeholder="Search the menu" value={searchQuery} onChange={e => search(e.target.value)} className="field pl-12! border-transparent! focus-visible:outline-white!" />
        </label>

        <nav aria-label="Pages" className="hidden md:flex md:order-3 lg:order-none md:pb-3 lg:pb-0 items-center gap-1">
          {NAV.map(([screen, label]) => (
            <button key={screen} onClick={() => setCurrentScreen(screen)} aria-current={currentScreen === screen ? 'page' : undefined}
              className={`min-h-11 px-2 font-semibold whitespace-nowrap underline-offset-8 decoration-2 hover:underline ${currentScreen === screen ? 'underline' : ''}`}>{label}</button>
          ))}
        </nav>

        {customerUser ? (
          <div className="relative col-start-2 row-start-1 md:ml-auto lg:ml-0" onMouseLeave={() => setIsMenuOpen(false)} onKeyDown={e => e.key === 'Escape' && setIsMenuOpen(false)}>
            <button onClick={() => setIsMenuOpen(!isMenuOpen)} aria-expanded={isMenuOpen} aria-label="Your account" className="w-11 h-11 rounded-full bg-berry-deep font-bold overflow-hidden flex items-center justify-center focus-visible:outline-white!">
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
          <button onClick={() => { setAuthModalMode('login'); setIsAuthModalOpen(true); }} className="col-start-2 row-start-1 min-h-11 px-3 font-semibold underline underline-offset-4">Sign in</button>
        )}

        {/* Phones use CartBar and BottomNav */}
        <button onClick={() => setCurrentScreen('cart')} className="hidden md:inline-flex items-center gap-2 h-12 px-4 rounded-xl bg-white text-berry font-bold whitespace-nowrap hover:bg-cream focus-visible:outline-white!">
          <ShoppingBag className="w-5 h-5" />{cart.length ? `₹${itemsTotal}` : 'Cart'}{cart.length > 0 && <span className="sr-only"> in your cart</span>}
        </button>
      </div>
    </header>
  );
};
