import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { ArrowLeft, Check, Plus, Minus, ShoppingBag } from 'lucide-react';
import { DietaryBadge } from '../common/DietaryBadge';
import { SUPPORT } from '../../config';

// A rough guide for the standard sizes; other sizes simply show no estimate
const SERVES: Record<string, string> = { '0.5kg': '4 to 6', '1kg': '8 to 10', '1.5kg': '12 to 15', '2kg': '16 to 20' };

export const CakeDetailScreen: React.FC = () => {
  const { selectedCake, setCurrentScreen, addToCart, cart, selectedCollege } = useApp();

  const [selectedWeightKey, setSelectedWeightKey] = useState<string>(
    selectedCake?.weights[0]?.key || '1kg'
  );
  const [selectedFlavourKey, setSelectedFlavourKey] = useState<string>(
    selectedCake?.flavours[0]?.key || 'Chocolate'
  );
  const [selectedToppings, setSelectedToppings] = useState<string[]>([]);
  const [selectedAddOns, setSelectedAddOns] = useState<string[]>([]);
  const [qty, setQty] = useState<number>(1);
  const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (selectedCake) {
      setSelectedWeightKey(selectedCake.weights[0]?.key || '1kg');
      setSelectedFlavourKey(selectedCake.flavours[0]?.key || 'Chocolate');
      setSelectedToppings([]);
      setSelectedAddOns([]);
      setQty(1);
      setActiveImageIndex(0);
      setToastMessage(null);
    }
  }, [selectedCake?.id]);

  if (!selectedCake) {
    return (
      <div className="page text-center space-y-6">
        <p className="font-serif text-3xl">No item selected</p>
        <button onClick={() => setCurrentScreen('catalog')} className="btn-primary">Back to the menu</button>
      </div>
    );
  }

  // Live Price Calculation
  const selectedWeight = selectedCake.weights.find(w => w.key === selectedWeightKey) || selectedCake.weights[0];
  const weightPrice = selectedWeight?.price || 0;

  const selectedFlavour = selectedCake.flavours.find(f => f.key === selectedFlavourKey) || selectedCake.flavours[0];
  const flavourExtra = selectedFlavour?.extra || 0;

  const toppingsExtra = selectedToppings.reduce((sum, key) => {
    const top = selectedCake.toppings.find(t => t.key === key);
    return sum + (top?.extra || 0);
  }, 0);

  const addOnsExtra = selectedAddOns.reduce((sum, key) => {
    const add = selectedCake.addOns.find(a => a.key === key);
    return sum + (add?.extra || 0);
  }, 0);

  const unitPrice = weightPrice + flavourExtra + toppingsExtra + addOnsExtra;
  const lineTotal = unitPrice * qty;

  const toggleTopping = (key: string) => {
    setSelectedToppings(prev => 
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );
  };

  const toggleAddOn = (key: string) => {
    setSelectedAddOns(prev => 
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );
  };

  const handleAddToCart = () => {
    const res = addToCart({
      cakeId: String(selectedCake._id || selectedCake.id),
      cakeName: selectedCake.name,
      image: selectedCake.images[0] || '',
      weightKey: selectedWeightKey,
      weightPrice,
      flavourKey: selectedFlavourKey,
      flavourExtra,
      toppingKeys: selectedToppings,
      toppingsExtra,
      addOnKeys: selectedAddOns,
      addOnsExtra,
      unitPrice,
      qty,
    });

    if (res.success) {
      setToastMessage({ 
        text: res.message || `Added ${qty}x ${selectedCake.name} (${selectedWeightKey}) to cart!`,
        type: 'success' 
      });
    } else {
      setToastMessage({ 
        text: res.message || 'Cart limit exceeded.', 
        type: 'error' 
      });
    }

    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  const isCake = (selectedCake.itemType || 'cake') === 'cake';

  const serves = SERVES[selectedWeightKey.replace(/\s/g, '').toLowerCase()];
  const option = (active: boolean) => `min-h-12 px-4 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
    active ? 'border-berry bg-berry/6 ring-1 ring-berry' : 'border-ink/20 hover:border-ink'}`;

  const extras = (title: string, options: { key: string; extra: number }[], selected: string[], toggle: (key: string) => void) => options.length > 0 && (
    <fieldset>
      <legend className="font-semibold text-lg mb-3">{title} <span className="font-normal text-muted text-base">optional</span></legend>
      <div className="grid sm:grid-cols-2 gap-2.5">
        {options.map(o => (
          <button key={o.key} type="button" aria-pressed={selected.includes(o.key)} onClick={() => toggle(o.key)} className={option(selected.includes(o.key))}>
            <span className="flex items-center gap-2.5">
              <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${selected.includes(o.key) ? 'bg-berry border-berry text-white' : 'border-ink/30'}`}>
                {selected.includes(o.key) && <Check className="w-3.5 h-3.5" />}
              </span>
              {o.key}
            </span>
            <span className="text-muted whitespace-nowrap">+₹{o.extra}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );

  return (
    <div className="page pt-6! sm:pt-8!">
      <button onClick={() => setCurrentScreen('catalog')} className="inline-flex items-center gap-2 min-h-11 text-muted hover:text-ink mb-4">
        <ArrowLeft className="w-4 h-4" />Back to {isCake ? 'cakes' : 'biscuits'}
      </button>

      <div className="grid lg:grid-cols-2 gap-10 lg:gap-14 items-start">
        <div className="lg:sticky lg:top-36 space-y-3">
          <div className="aspect-square rounded-2xl overflow-hidden bg-blush">
            <img src={selectedCake.images[activeImageIndex] || selectedCake.images[0]} alt={selectedCake.name} className="w-full h-full object-cover" />
          </div>
          {selectedCake.images.length > 1 && (
            <div className="flex flex-wrap gap-3">
              {selectedCake.images.map((img, idx) => (
                <button key={idx} onClick={() => setActiveImageIndex(idx)} aria-label={`Photo ${idx + 1}`} className={`w-20 h-20 rounded-xl overflow-hidden ring-offset-2 ${activeImageIndex === idx ? 'ring-2 ring-berry' : 'opacity-70 hover:opacity-100'}`}>
                  <img src={img} alt="" onError={e => { e.currentTarget.parentElement!.hidden = true; }} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-8">
          <div className="space-y-4">
            <h1 className="page-title">{selectedCake.name}</h1>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted">
              <DietaryBadge dietary={selectedCake.dietary} />
              {selectedCake.category}
            </div>
            <p className="text-lg text-muted">{selectedCake.description}</p>
          </div>

          <fieldset>
            <legend className="font-semibold text-lg mb-3">{isCake ? 'Size' : 'Pack size'}</legend>
            <div className="grid grid-cols-3 gap-2.5">
              {selectedCake.weights.map(w => (
                <button key={w.key} type="button" aria-pressed={selectedWeightKey === w.key} onClick={() => setSelectedWeightKey(w.key)} className={`${option(selectedWeightKey === w.key)} flex-col items-start! gap-0!`}>
                  <span className="font-semibold">{w.key}</span>
                  <span className="text-muted">₹{w.price}</span>
                </button>
              ))}
            </div>
            {isCake && serves && <p className="text-muted mt-2.5">{selectedWeightKey} serves about {serves} people.</p>}
          </fieldset>

          <fieldset>
            <legend className="font-semibold text-lg mb-3">{isCake ? 'Flavour' : 'Variety'}</legend>
            <div className="grid gap-2.5">
              {selectedCake.flavours.map(f => (
                <button key={f.key} type="button" aria-pressed={selectedFlavourKey === f.key} onClick={() => setSelectedFlavourKey(f.key)} className={option(selectedFlavourKey === f.key)}>
                  {f.key}<span className="text-muted whitespace-nowrap">{f.extra > 0 ? `+₹${f.extra}` : 'Included'}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {extras(isCake ? 'Toppings' : 'Garnishes', selectedCake.toppings, selectedToppings, toggleTopping)}
          {extras(isCake ? 'Candles and extras' : 'Gifting', selectedCake.addOns, selectedAddOns, toggleAddOn)}

          <div className="border-t border-line pt-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-1 border border-ink/20 rounded-full p-1">
                <button type="button" aria-label="One fewer" onClick={() => setQty(q => Math.max(1, q - 1))} className="w-11 h-11 rounded-full hover:bg-blush flex items-center justify-center"><Minus className="w-4 h-4" /></button>
                <span aria-live="polite" className="w-8 text-center font-semibold">{qty}</span>
                <button type="button" aria-label="One more" onClick={() => setQty(q => q + 1)} className="w-11 h-11 rounded-full hover:bg-blush flex items-center justify-center"><Plus className="w-4 h-4" /></button>
              </div>
              <p className="text-right">
                <span className="block text-3xl font-semibold">₹{lineTotal}</span>
                {qty > 1 && <span className="text-muted">₹{unitPrice} each</span>}
              </p>
            </div>

            <button onClick={handleAddToCart} className="btn-primary w-full min-h-14! text-lg!"><ShoppingBag className="w-5 h-5" />Add to cart</button>

            <div aria-live="polite">
              {toastMessage && (
                <div className={`p-4 rounded-xl flex items-center justify-between gap-3 ${toastMessage.type === 'success' ? 'bg-emerald-50 text-emerald-900' : 'bg-red-50 text-red-900'}`}>
                  <span>{toastMessage.text}</span>
                  {toastMessage.type === 'success' && <button onClick={() => setCurrentScreen('cart')} className="font-semibold underline underline-offset-4 whitespace-nowrap">View cart</button>}
                </div>
              )}
            </div>

            <dl className="grid sm:grid-cols-[auto_1fr] gap-x-6 gap-y-1 sm:gap-y-2.5 text-muted">
              <dt className="font-semibold text-ink">Collect from</dt><dd className="mb-2 sm:mb-0">{selectedCollege?.pickupPoint || 'CakeCampus Point'}, {SUPPORT.pickupHours}</dd>
              <dt className="font-semibold text-ink">Order by</dt><dd className="mb-2 sm:mb-0">6 PM the day before pickup</dd>
              {isCake && <><dt className="font-semibold text-ink">Name on cake</dt><dd className="mb-2 sm:mb-0">Add up to 45 characters at checkout</dd></>}
              <dt className="font-semibold text-ink">Allergies</dt><dd>Ask us about ingredients before you order: <a className="text-berry underline underline-offset-4" href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`}>{SUPPORT.phone}</a></dd>
              <dt className="font-semibold text-ink">Cart limit</dt><dd>3 different items per order ({cart.length} in your cart)</dd>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
};
