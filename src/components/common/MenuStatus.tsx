import React from 'react';
import { useApp } from '../../context/AppContext';

/** Shown in place of the menu while there are no items */
export const MenuStatus: React.FC = () => {
  const { isLoadingCakes, fetchCakes } = useApp();
  return isLoadingCakes ? (
    <p role="status" className="py-24 text-center text-muted">Loading the menu…</p>
  ) : (
    <div role="alert" className="py-20 text-center space-y-5">
      <p className="font-serif text-2xl">We couldn’t load the menu</p>
      <button onClick={() => fetchCakes()} className="btn-line">Try again</button>
    </div>
  );
};
