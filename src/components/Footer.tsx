import React from 'react';
import { useApp } from '../context/AppContext';
import { SUPPORT } from '../config';
import { BrandLogo } from './common/BrandLogo';
import { ScreenType } from '../types';

const LINKS: [ScreenType, string][] = [
  ['catalog', 'Menu'], ['track', 'My orders'], ['about', 'About'], ['contact', 'Help and contact'], ['policies', 'Refunds and policies'], ['admin', 'Admin']
];

export const Footer: React.FC = () => {
  const { currentScreen, setCurrentScreen, selectedCollege, cakes } = useApp();
  const hasBiscuits = cakes.some(c => c.itemType === 'biscuit' && c.isAvailable !== false);
  const link = 'min-h-11 md:min-h-8 inline-flex items-center hover:text-ink hover:underline underline-offset-4';
  return (
    // Phones show it at the end of the home page only; the other screens end like an app does
    <footer className={`text-muted px-2.5 md:px-8 pb-40 md:pb-8 ${currentScreen === 'home' ? '' : 'hidden md:block'}`}>
      <div className="panel max-w-7xl mx-auto px-5 sm:px-8 py-8 md:py-10 grid grid-cols-1 gap-6 md:grid-cols-[1.3fr_1fr_1fr_1fr]">
        <div>
          <BrandLogo className="text-ink" />
          <p className="mt-2">Fresh cakes{hasBiscuits && ' and biscuits'}, collected on your campus.</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 md:grid-cols-1 justify-items-start">
          {LINKS.map(([screen, label]) => <button key={screen} onClick={() => setCurrentScreen(screen)} className={link}>{label}</button>)}
        </nav>
        <div>
          <p className="font-semibold text-ink mb-1">Collect from</p>
          <p>{selectedCollege.pickupPoint}<br />{selectedCollege.name}<br />{SUPPORT.pickupHours}, daily</p>
        </div>
        <div className="flex flex-col items-start">
          <p className="font-semibold text-ink">Get help</p>
          <a className={link} href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`}>{SUPPORT.phone}</a>
          <a className={`${link} break-all`} href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a>
        </div>
      </div>
    </footer>
  );
};
