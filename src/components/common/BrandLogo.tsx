import React from 'react';
import { Cake } from 'lucide-react';

/** The CakeCampus logo: a white cake on a chocolate tile, with the name beside it. index.html holds the same tile as the tab icon. */
export const BrandLogo: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`inline-flex items-center gap-[10px] text-left ${className}`}>
    <span className="logo-tile"><Cake className="w-1/2 h-1/2" /></span>
    <span className="logo-word">CakeCampus</span>
  </span>
);
