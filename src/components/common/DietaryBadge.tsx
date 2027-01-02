import React from 'react';

/** The square-and-dot mark used on food packaging in India: green for vegetarian, brown for egg. */
export const DietaryBadge: React.FC<{ dietary?: 'eggless' | 'egg'; className?: string; children?: React.ReactNode }> = ({ dietary = 'eggless', className = '', children }) => {
  const egg = dietary === 'egg';
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${egg ? 'text-amber-950' : 'text-emerald-800'} ${className}`}>
      <span className="w-3.5 h-3.5 rounded-[3px] border-[1.5px] border-current flex items-center justify-center shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-current" />
      </span>
      {children ?? (egg ? 'Contains egg' : 'Eggless')}
    </span>
  );
};
