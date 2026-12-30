import React from 'react';
import { useApp } from '../../context/AppContext';
import { CakeItem } from '../../types';
import { DietaryBadge } from './DietaryBadge';
import { AddToCart } from './AddToCart';

export const CakeCard: React.FC<{ item: CakeItem; className?: string }> = ({ item, className = '' }) => {
  const { setSelectedCake, setCurrentScreen } = useApp();
  const sizes = item.weights.map(w => w.key);
  return (
    <article className={`relative flex flex-col ${className}`}>
      <button onClick={() => { setSelectedCake(item); setCurrentScreen('cake-detail'); }} className="text-left rounded-2xl">
        <span className="block w-full aspect-square rounded-2xl overflow-hidden bg-blush">
          <img src={item.images[0]} alt="" loading="lazy" className="w-full h-full object-cover" />
        </span>
        {/* Room for the Add button, which overlaps the bottom of the photo */}
        <DietaryBadge dietary={item.dietary} className="mt-7 text-xs" />
        <span className="block font-semibold leading-snug line-clamp-2 mt-1">{item.name}</span>
        <span className="block text-sm text-muted mt-0.5">{sizes.length > 1 ? `${sizes[0]} to ${sizes[sizes.length - 1]}` : sizes[0]}</span>
        <span className="block mt-1">{sizes.length > 1 && <span className="text-sm text-muted">From </span>}<span className="font-bold">₹{Math.min(...item.weights.map(w => w.price))}</span></span>
      </button>
      {/* A square as wide as the card lines the button up with the photo's bottom edge */}
      <div className="absolute inset-x-0 top-0 aspect-square pointer-events-none">
        <div className="absolute right-2 -bottom-5 pointer-events-auto"><AddToCart item={item} /></div>
      </div>
    </article>
  );
};
