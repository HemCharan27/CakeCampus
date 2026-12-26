import React from 'react';
import { useApp } from '../../context/AppContext';
import { CakeItem } from '../../types';
import { DietaryBadge } from './DietaryBadge';

export const CakeCard: React.FC<{ item: CakeItem }> = ({ item }) => {
  const { setSelectedCake, setCurrentScreen } = useApp();
  return (
    <button
      onClick={() => { setSelectedCake(item); setCurrentScreen('cake-detail'); }}
      className="group text-left flex flex-col"
    >
      <span className="block w-full aspect-4/5 sm:aspect-square rounded-2xl overflow-hidden bg-blush">
        <img src={item.images[0]} alt="" loading="lazy" className="w-full h-full object-cover group-hover:scale-104 transition-transform duration-700" />
      </span>
      <span className="pt-4 flex items-start justify-between gap-3">
        <span className="font-serif text-xl leading-snug group-hover:text-berry transition-colors">{item.name}</span>
        <span className="font-semibold whitespace-nowrap pt-0.5">₹{Math.min(...item.weights.map(w => w.price))}<span className="text-muted font-normal">+</span></span>
      </span>
      <span className="text-muted line-clamp-2 mt-1.5">{item.description}</span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-3 text-sm text-muted">
        <DietaryBadge dietary={item.dietary} />
        {item.weights.map(w => w.key).join(', ')}
      </span>
    </button>
  );
};
