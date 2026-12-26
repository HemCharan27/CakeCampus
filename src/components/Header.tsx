import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ShoppingBag, MapPin, LogOut, PackageCheck, ChevronDown, Info, MessageSquare, Shield } from 'lucide-react';
import { ScreenType } from '../types';
import { orderDeadline } from '../config';

const NAV: [ScreenType, string][] = [
  ['home', 'Home'], ['catalog', 'Menu'], ['track', 'My orders'], ['about', 'About'], ['contact', 'Contact']
];

export const Header: React.FC = () => {
  const { currentScreen, setCurrentScreen, cart, customerUser, selectedCollege, logoutCustomer, setIsAuthModalOpen, setAuthModalMode, customerOrders } = useApp();
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);

  const menu: { icon: any; label: string; onClick: () => void }[] = [
    { icon: MapPin, label: 'Switch campus', onClick: () => setCurrentScreen('college-select') },
    { icon: PackageCheck, label: `My orders (${customerOrders.length})`, onClick: () => setCurrentScreen('track') },
    { icon: Info, label: 'About', onClick: () => setCurrentScreen('about') },
    { icon: MessageSquare, label: 'Contact and FAQ', onClick: () => setCurrentScreen('contact') },
    { icon: Shield, label: 'Admin', onClick: () => setCurrentScreen('admin') },
    { icon: LogOut, label: 'Sign out', onClick: logoutCustomer }
  ];

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-line">
      <p className="bg-ink text-white text-sm py-2 px-4 text-center">
        {orderDeadline().text}
        <span className="hidden sm:inline"> at {selectedCollege?.pickupPoint || 'CakeCampus Point'}</span>
      </p>

      <div className="max-w-6xl mx-auto px-5 sm:px-8 h-18 flex items-center justify-between gap-4">
        <button onClick={() => setCurrentScreen('home')} className="font-serif text-2xl lg:text-3xl leading-none">CakeCampus</button>

        <nav aria-label="Main" className="hidden md:flex items-center gap-5 lg:gap-8">
          {NAV.map(([screen, label]) => {
            const active = currentScreen === screen || (screen === 'catalog' && currentScreen === 'cake-detail');
            return (
              <button
                key={screen}
                onClick={() => setCurrentScreen(screen)}
                aria-current={active ? 'page' : undefined}
                className={`py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${active ? 'border-berry text-ink' : 'border-transparent text-muted hover:text-ink'}`}
              >{label}</button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 lg:gap-3">
          {customerUser ? (
            <div className="relative" onMouseLeave={() => setIsProfileMenuOpen(false)}>
              <button
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                aria-expanded={isProfileMenuOpen}
                aria-label="Your account"
                className="flex items-center gap-2 p-1 pr-2 rounded-full border border-line hover:bg-blush transition-colors"
              >
                {customerUser.avatarUrl ? (
                  <img src={customerUser.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover" />
                ) : (
                  <span className="w-9 h-9 rounded-full bg-cream font-semibold flex items-center justify-center">{customerUser.name.charAt(0).toUpperCase()}</span>
                )}
                <span className="hidden lg:inline font-medium max-w-24 truncate">{customerUser.name.split(' ')[0]}</span>
                <ChevronDown className="w-4 h-4 text-muted" />
              </button>

              {isProfileMenuOpen && (
                <div className="absolute right-0 top-full pt-2 w-64 z-50">
                  <div className="panel p-2 shadow-xl">
                    <div className="px-3 py-2.5 mb-1 border-b border-line">
                      <p className="font-semibold truncate">{customerUser.name}</p>
                      <p className="text-sm text-muted truncate">{customerUser.email}</p>
                      {selectedCollege && <p className="text-sm text-muted truncate">{selectedCollege.name}</p>}
                    </div>
                    {menu.map(({ icon: Icon, label, onClick }) => (
                      <button key={label} onClick={() => { onClick(); setIsProfileMenuOpen(false); }} className="w-full px-3 py-2.5 rounded-xl text-left hover:bg-blush flex items-center gap-3">
                        <Icon className="w-4 h-4 text-muted" />{label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button onClick={() => { setAuthModalMode('login'); setIsAuthModalOpen(true); }} className="btn-line min-h-11! px-5!">Sign in</button>
          )}

          {/* Phones use the cart in BottomNav */}
          <button onClick={() => setCurrentScreen('cart')} className="btn-primary min-h-11! px-5! hidden! md:inline-flex!">
            <ShoppingBag className="w-4 h-4" />Cart{cart.length > 0 && ` (${cart.length})`}
          </button>
        </div>
      </div>
    </header>
  );
};
