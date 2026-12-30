import React from 'react';
import { useApp } from '../../context/AppContext';

/** Shown in place of the menu while there are no items */
export const MenuStatus: React.FC = () => {
  const { isLoadingCakes, fetchCakes } = useApp();
  return isLoadingCakes ? (
    <p role="status" className="py-16 text-center text-muted">Loading the menu…</p>
  ) : (
    <div role="alert" className="py-14 text-center space-y-4">
      <p className="text-xl font-bold">We couldn’t load the menu</p>
      <button onClick={() => fetchCakes()} className="btn-line">Try again</button>
    </div>
  );
};
