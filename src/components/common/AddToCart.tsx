import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CakeItem, CartItem } from '../../types';
import { Stepper } from './Stepper';

const cartId = (item: CakeItem) => String(item._id || item.id);
const extrasOf = (line: CartItem) => [...line.toppingKeys, ...line.addOnKeys];

/** Choose a size, with the first flavour and nothing extra. Other choices are made on the item's own page. */
const SizeSheet: React.FC<{ item: CakeItem; onClose: () => void }> = ({ item, onClose }) => {
  const { cart, addToCart, updateCartQty, itemsTotal, setSelectedCake, setCurrentScreen } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  useEffect(() => { ref.current?.showModal(); }, []);

  const flavour = item.flavours[0];
  const lines = cart.filter(l => l.cakeId === cartId(item));
  const isPlain = (l: CartItem) => l.flavourKey === (flavour?.key || '') && !extrasOf(l).length;
  const customised = lines.filter(l => !isPlain(l));

  const add = (weightKey: string, weightPrice: number) => {
    const flavourExtra = flavour?.extra || 0;
    const res = addToCart({
      cakeId: cartId(item), cakeName: item.name, image: item.images[0] || '',
      weightKey, weightPrice, flavourKey: flavour?.key || '', flavourExtra,
      toppingKeys: [], toppingsExtra: 0, addOnKeys: [], addOnsExtra: 0,
      unitPrice: weightPrice + flavourExtra, qty: 1
    });
    setError(res.success ? '' : res.message || 'This could not be added.');
  };

  const customise = () => { setSelectedCake(item); setCurrentScreen('cake-detail'); };

  return (
    <dialog ref={ref} onClose={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }} aria-label={`Choose a size of ${item.name}`} className="sheet">
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <img src={item.images[0]} alt="" className="w-14 h-14 rounded-xl object-cover bg-blush" />
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-bold leading-tight">{item.name}</h2>
            {flavour && <p className="text-sm text-muted mt-0.5">With {flavour.key} flavour, no extras</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="icon-btn -mt-1 -mr-2"><X className="w-5 h-5" /></button>
        </div>

        <ul className="divide-y divide-line border-y border-line">
          {item.weights.map(w => {
            const line = lines.find(l => l.weightKey === w.key && isPlain(l));
            return (
              <li key={w.key} className="py-2.5 flex items-center gap-3">
                <span className="flex-1 font-medium">{w.key}</span>
                <span className="font-bold">₹{w.price + (flavour?.extra || 0)}</span>
                <span className="w-28 flex justify-end">
                  {line
                    ? <Stepper qty={line.qty} label={`${item.name}, ${w.key}`} onChange={q => { setError(''); updateCartQty(line.id, q); }} />
                    : <button type="button" onClick={() => add(w.key, w.price)} aria-label={`Add ${item.name}, ${w.key}`} className="w-full h-11 rounded-xl border border-berry text-berry font-bold hover:bg-berry/8">Add</button>}
                </span>
              </li>
            );
          })}
        </ul>

        {customised.length > 0 && (
          <div>
            <h3 className="font-semibold">Also in your cart, with your choices</h3>
            <ul>
              {customised.map(l => (
                <li key={l.id} className="py-2 flex items-center gap-3">
                  <span className="flex-1 text-sm text-muted">{[l.weightKey, l.flavourKey, ...extrasOf(l)].join(', ')}</span>
                  <Stepper qty={l.qty} label={`${item.name}, ${l.weightKey}, ${l.flavourKey}`} onChange={q => updateCartQty(l.id, q)} />
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && <p role="alert" className="notice-error">{error}</p>}

        <button type="button" onClick={customise} className="w-full min-h-11 flex items-center justify-between font-semibold text-berry">
          Choose another flavour, toppings or candles <ChevronRight className="w-5 h-5 shrink-0" />
        </button>
        {cart.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={onClose} className="btn-line">Keep shopping</button>
            <button type="button" onClick={() => setCurrentScreen('cart')} className="btn-primary">View cart, ₹{itemsTotal}</button>
          </div>
        )}
      </div>
    </dialog>
  );
};

/** "Add" on a menu card. It turns into minus / count / plus once the item is in the cart. */
export const AddToCart: React.FC<{ item: CakeItem }> = ({ item }) => {
  const { cart, updateCartQty } = useApp();
  const [isOpen, setIsOpen] = useState(false);
  const lines = cart.filter(l => l.cakeId === cartId(item));
  const qty = lines.reduce((n, l) => n + l.qty, 0);

  // With two sizes in the cart, only the sheet can tell which one to change
  const change = (next: number) => lines.length === 1 ? updateCartQty(lines[0].id, next) : setIsOpen(true);

  return (
    <>
      {qty > 0
        ? <Stepper qty={qty} label={item.name} onChange={change} className="shadow-md" />
        : <button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" aria-label={`Add ${item.name}`} className="h-11 min-w-20 px-4 rounded-xl bg-white border border-berry text-berry font-bold shadow-md hover:bg-blush">Add</button>}
      {isOpen && <SizeSheet item={item} onClose={() => setIsOpen(false)} />}
    </>
  );
};
