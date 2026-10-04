import React from 'react';

interface DietaryBadgeProps {
  dietary?: 'eggless' | 'egg';
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  variant?: 'dark' | 'light';
  className?: string;
}

export const DietaryBadge: React.FC<DietaryBadgeProps> = ({
  dietary = 'eggless',
  size = 'md',
  showLabel = true,
  variant = 'dark',
  className = ''
}) => {
  const isEggless = dietary !== 'egg';

  const iconSize = size === 'sm' ? 'w-3 h-3' : size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const dotSize = size === 'sm' ? 'w-1.5 h-1.5' : size === 'lg' ? 'w-2 h-2' : 'w-1.5 h-1.5';
  const textSize = size === 'sm' ? 'text-[9px]' : size === 'lg' ? 'text-xs' : 'text-[10px]';

  const badgeTheme = variant === 'light'
    ? isEggless
      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
      : 'bg-amber-50 text-amber-900 border-amber-300'
    : isEggless
      ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500/40'
      : 'bg-amber-950/90 text-amber-300 border-amber-500/40';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 ${textSize} font-bold tracking-wide border shadow-xs ${badgeTheme} ${className}`}
      title={isEggless ? '100% Eggless (Vegetarian)' : 'Contains Egg'}
    >
      <span
        className={`${iconSize} rounded-[2px] border flex items-center justify-center shrink-0 ${
          isEggless ? 'border-emerald-500 bg-emerald-500/10' : 'border-amber-600 bg-amber-600/10'
        }`}
      >
        <span
          className={`${dotSize} rounded-full ${
            isEggless ? 'bg-emerald-500' : 'bg-amber-600'
          }`}
        />
      </span>
      {showLabel && (
        <span>{isEggless ? 'Eggless' : 'Contains Egg'}</span>
      )}
    </span>
  );
};
