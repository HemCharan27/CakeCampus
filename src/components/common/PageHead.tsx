import React from 'react';
import { ArrowLeft } from 'lucide-react';

/** Title with a back button. On phones it is the bar at the top of the screen, in place of the shop header. */
export const PageHead: React.FC<{ title: string; onBack: () => void; backLabel: string; children?: React.ReactNode }> = ({ title, onBack, backLabel, children }) => (
  <div className="sticky top-0 z-30 bg-white md:static short:static">
    <div className="max-w-7xl mx-auto pl-[8px] pr-[20px] sm:px-8 min-h-16 md:pt-12 flex flex-wrap justify-end items-center gap-[4px] md:gap-2">
      <button onClick={onBack} aria-label={backLabel} className="icon-btn md:-ml-3"><ArrowLeft className="w-5 h-5" /></button>
      <h1 className="flex-1 min-w-min font-serif text-[1.7rem] md:text-5xl md:leading-tight">{title}</h1>
      {children}
    </div>
  </div>
);
