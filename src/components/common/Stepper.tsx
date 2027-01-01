import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { MAX_QTY } from '../../config';

/** The minus / count / plus control used everywhere a quantity can change */
export const Stepper: React.FC<{ qty: number; label: string; onChange: (qty: number) => void; className?: string }> = ({ qty, label, onChange, className = '' }) => (
  <div role="group" aria-label={`Quantity of ${label}`} className={`inline-flex items-center rounded-full bg-berry text-white font-bold ${className}`}>
    <button type="button" aria-label={`One fewer ${label}`} onClick={() => onChange(qty - 1)} className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-berry-deep"><Minus className="w-4 h-4" /></button>
    <span aria-live="polite" className="min-w-5 text-center">{qty}</span>
    <button type="button" aria-label={`One more ${label}`} onClick={() => onChange(qty + 1)} disabled={qty >= MAX_QTY} className="disabled:opacity-50 w-11 h-11 rounded-full flex items-center justify-center hover:bg-berry-deep"><Plus className="w-4 h-4" /></button>
  </div>
);
