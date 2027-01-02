import React from 'react';
import { useApp } from '../../context/AppContext';

/** Shown in place of the menu while there are no items */
export const MenuStatus: React.FC = () => {
  const { isLoadingCakes, fetchCakes } = useApp();
  return isLoadingCakes ? (
    <div role="status" className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-9">
      <span className="sr-only">Loading the menu…</span>
      {[1, 2, 3].map(i => (
        <div key={i} className="panel overflow-hidden pb-6 animate-pulse">
          <div className="aspect-5/4 bg-cream" />
          <div className="h-6 w-2/3 rounded-full bg-cream mt-4 mx-4" />
          <div className="h-5 w-1/4 rounded-full bg-cream mt-3 mx-4" />
        </div>
      ))}
    </div>
  ) : (
    <div role="alert" className="panel py-14 px-5 text-center space-y-4">
      <p className="text-xl font-bold">We couldn’t load the menu</p>
      <button onClick={() => fetchCakes()} className="btn-line">Try again</button>
    </div>
  );
};
