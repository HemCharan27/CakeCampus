import React from 'react';
import { useApp } from '../context/AppContext';
import { SUPPORT } from '../config';
import { ScreenType } from '../types';

const LINKS: [ScreenType, string][] = [
  ['catalog', 'Menu'], ['track', 'My orders'], ['about', 'About'], ['contact', 'Contact and FAQ'], ['admin', 'Admin']
];

export const Footer: React.FC = () => {
  const { setCurrentScreen, selectedCollege } = useApp();
  return (
    <footer className="bg-ink text-white/75 pb-24 md:pb-0">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="space-y-3">
          <p className="font-serif text-3xl text-white">CakeCampus</p>
          <p className="max-w-xs">Fresh cakes and biscuits, collected on your campus.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-col items-start gap-2.5">
          {LINKS.map(([screen, label]) => (
            <button key={screen} onClick={() => setCurrentScreen(screen)} className="hover:text-white hover:underline underline-offset-4">{label}</button>
          ))}
        </nav>
        <div className="space-y-2.5">
          <p className="font-semibold text-white">Collect from</p>
          <p>{selectedCollege?.pickupPoint || 'CakeCampus Point'}<br />{selectedCollege?.name}</p>
          <p>{SUPPORT.pickupHours}, daily</p>
        </div>
        <div className="space-y-2.5">
          <p className="font-semibold text-white">Get help</p>
          <p><a className="hover:text-white hover:underline underline-offset-4" href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`}>{SUPPORT.phone}</a></p>
          <p><a className="hover:text-white hover:underline underline-offset-4 break-all" href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a></p>
        </div>
      </div>
    </footer>
  );
};
