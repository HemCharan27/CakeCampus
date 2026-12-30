import React from 'react';
import { useApp } from '../context/AppContext';
import { SUPPORT } from '../config';
import { ScreenType } from '../types';

const LINKS: [ScreenType, string][] = [
  ['catalog', 'Menu'], ['track', 'My orders'], ['about', 'About'], ['contact', 'Help and contact'], ['admin', 'Admin']
];

export const Footer: React.FC = () => {
  const { currentScreen, setCurrentScreen, selectedCollege } = useApp();
  const link = 'min-h-11 md:min-h-8 inline-flex items-center hover:text-white hover:underline underline-offset-4';
  return (
    // Phones show it at the end of the home page only; the other screens end like an app does
    <footer className={`bg-ink text-white/80 pb-36 md:pb-0 ${currentScreen === 'home' ? '' : 'hidden md:block'}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 md:py-10 grid gap-6 md:grid-cols-[1.3fr_1fr_1fr_1fr]">
        <div>
          <p className="font-serif text-2xl text-white">CakeCampus</p>
          <p className="mt-1">Fresh cakes and biscuits, collected on your campus.</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 md:grid-cols-1 justify-items-start">
          {LINKS.map(([screen, label]) => <button key={screen} onClick={() => setCurrentScreen(screen)} className={link}>{label}</button>)}
        </nav>
        <div>
          <p className="font-semibold text-white mb-1">Collect from</p>
          <p>{selectedCollege?.pickupPoint || 'CakeCampus Point'}<br />{selectedCollege?.name}<br />{SUPPORT.pickupHours}, daily</p>
        </div>
        <div className="flex flex-col items-start">
          <p className="font-semibold text-white">Get help</p>
          <a className={link} href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`}>{SUPPORT.phone}</a>
          <a className={`${link} break-all`} href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a>
        </div>
      </div>
    </footer>
  );
};
