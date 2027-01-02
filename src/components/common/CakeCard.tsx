import React, { useRef } from 'react';
import { flushSync } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { CakeItem } from '../../types';
import { DietaryBadge } from './DietaryBadge';
import { AddToCart } from './AddToCart';

export const CakeCard: React.FC<{ item: CakeItem; className?: string }> = ({ item, className = '' }) => {
  const { openCake, formatPrice } = useApp();
  const photo = useRef<HTMLImageElement>(null);

  // The photo grows into the cake's own page where the browser can do that; everywhere else the page just opens
  const open = () => {
    if (!document.startViewTransition || !photo.current) return openCake(item);
    photo.current.style.viewTransitionName = 'cake-photo';
    document.startViewTransition(() => flushSync(() => openCake(item)));
  };

  return (
    <article className={`tilt panel p-3 pb-4 flex flex-col ${className}`}>
      <button onClick={open} className="relative text-left rounded-[1.25rem]">
        <span className="block w-full aspect-5/4 rounded-[1.25rem] overflow-hidden shadow-[0_12px_20px_-10px_rgb(58_34_28/0.5)] bg-blush">
          <img ref={photo} src={item.images[0]} alt="" loading="lazy" className="w-full h-full object-cover" />
        </span>
        <DietaryBadge dietary={item.dietary} className="absolute top-3 left-3 bg-white rounded-full pl-2 pr-3 py-1" />
        <span className="block font-serif text-[1.4rem] leading-tight mt-3.5 px-2">{item.name}</span>
      </button>
      <div className="mt-auto pt-2 px-2 flex items-center justify-between gap-3">
        <p>{item.weights.length > 1 && <span className="text-muted">From </span>}<span className="text-lg font-bold">{formatPrice(Math.min(...item.weights.map(w => w.price)))}</span></p>
        <AddToCart item={item} />
      </div>
    </article>
  );
};
