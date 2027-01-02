import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { ArrowLeft, Check, ShoppingBag } from 'lucide-react';
import { DietaryBadge } from '../common/DietaryBadge';
import { Stepper } from '../common/Stepper';
import { MenuStatus } from '../common/MenuStatus';
import { CHARGE_LABEL, SUPPORT } from '../../config';

// A rough guide for the standard sizes; other sizes simply show no estimate
const SERVES: Record<string, string> = { '0.5kg': '4 to 6', '1kg': '8 to 10', '1.5kg': '12 to 15', '2kg': '16 to 20' };

export const CakeDetailScreen: React.FC = () => {
  const { selectedCake, cakes, orderCharge, setCurrentScreen, addToCart, cart, selectedCollege, formatPrice } = useApp();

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

  // Opened from a link: the menu may still be loading, or the item may be gone. Hidden items only reach this page after an admin visit.
  if (!selectedCake || selectedCake.isAvailable === false) {
    return cakes.length === 0 ? <MenuStatus /> : (
      <div className="page text-center space-y-6">
        <h1 className="font-serif text-2xl">This item is no longer on the menu</h1>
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
        text: res.message || `Added ${qty} × ${selectedCake.name}, ${selectedWeightKey}`,
        type: 'success' 
      });
    } else {
      setToastMessage({ 
        text: res.message || 'This could not be added.', 
        type: 'error' 
      });
    }

    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  const isCake = (selectedCake.itemType || 'cake') === 'cake';

  const serves = SERVES[selectedWeightKey.replace(/\s/g, '').toLowerCase()];
  const cartCount = cart.reduce((n, l) => n + l.qty, 0);
  const row = 'w-full min-h-12 py-2.5 flex items-center gap-3 text-left';
  const mark = (active: boolean, shape: string) => (
    <span className={`w-5.5 h-5.5 border-2 flex items-center justify-center shrink-0 ${shape} ${active ? 'bg-berry border-berry text-white' : 'border-ink/45'}`}>{active && <Check className="w-3.5 h-3.5" strokeWidth={3} />}</span>
  );

  const extras = (title: string, options: { key: string; extra: number }[], selected: string[], toggle: (key: string) => void) => options.length > 0 && (
    <fieldset>
      <legend className="font-serif text-2xl">{title} <span className="font-sans font-normal text-muted text-base">(optional)</span></legend>
      <div className="divide-y divide-line">
        {options.map(o => (
          <button key={o.key} type="button" aria-pressed={selected.includes(o.key)} onClick={() => toggle(o.key)} className={row}>
            {mark(selected.includes(o.key), 'rounded-md')}<span className="flex-1 min-w-0 wrap-anywhere">{o.key}</span><span className="text-muted">+{formatPrice(o.extra)}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );

  return (
    <div className="max-w-7xl mx-auto px-2.5 md:px-8 pt-2.5 md:py-4 pb-32 md:pb-8">
      <button onClick={() => setCurrentScreen('catalog')} className="hidden md:inline-flex btn-line min-h-11! mb-5">
        <ArrowLeft className="w-4 h-4" />Back to the menu
      </button>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-10 items-start">
        <div className="relative md:sticky md:top-28 space-y-3">
          <div className="tilt panel p-2.5 md:p-4"><div className="aspect-square rounded-[1.25rem] overflow-hidden bg-blush">
            <img style={{ viewTransitionName: 'cake-photo' }} src={selectedCake.images[activeImageIndex] || selectedCake.images[0]} alt={selectedCake.name} className="w-full h-full object-cover" />
          </div></div>
          <div className="md:hidden absolute top-5 inset-x-5 flex justify-between">
            <button onClick={() => setCurrentScreen('catalog')} aria-label="Back to the menu" className="icon-btn glass-bar"><ArrowLeft className="w-5 h-5" /></button>
            <button onClick={() => setCurrentScreen('cart')} aria-label={`View cart, ${cartCount} items`} className="icon-btn glass-bar relative">
              <ShoppingBag className="w-5 h-5" />
              {cartCount > 0 && <span className="absolute -top-1.5 -right-1.5 bg-berry text-white text-xs font-bold min-w-5 h-5 px-1 rounded-full flex items-center justify-center">{cartCount}</span>}
            </button>
          </div>
          {selectedCake.images.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar px-5 py-1 md:px-1">
              {selectedCake.images.map((img, idx) => (
                <button key={idx} onClick={() => setActiveImageIndex(idx)} aria-label={`Photo ${idx + 1}`} aria-pressed={activeImageIndex === idx} className={`w-16 h-16 shrink-0 rounded-2xl overflow-hidden ring-offset-2 ${activeImageIndex === idx ? 'ring-2 ring-berry' : ''}`}>
                  <img src={img} alt="" onError={e => { e.currentTarget.parentElement!.hidden = true; }} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="panel p-5 md:p-9 space-y-9">
          <div>
            <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted"><DietaryBadge dietary={selectedCake.dietary} />{selectedCake.category}</div>
            <h1 className="font-serif text-4xl md:text-5xl leading-[1.05] mt-2.5">{selectedCake.name}</h1>
            <p className="text-muted mt-3 md:text-lg">{selectedCake.description}</p>
          </div>

          <fieldset>
            <legend className="font-serif text-2xl mb-2">{isCake ? 'Size' : 'Pack size'}</legend>
            <div className="grid grid-cols-3 gap-2.5">
              {selectedCake.weights.map(w => {
                const active = selectedWeightKey === w.key;
                return (
                  <button key={w.key} type="button" aria-pressed={active} onClick={() => setSelectedWeightKey(w.key)} className={`min-h-18 px-2 rounded-2xl border-2 text-center ${active ? 'border-berry bg-cream' : 'border-ink/20 hover:border-ink'}`}>
                    <span className="block font-semibold">{w.key}</span>
                    <span className="block text-muted">{formatPrice(w.price)}</span>
                  </button>
                );
              })}
            </div>
            {isCake && serves && <p className="text-sm text-muted mt-3">{selectedWeightKey} serves about {serves} people.</p>}
          </fieldset>

          <fieldset>
            <legend className="font-serif text-2xl">{isCake ? 'Flavour' : 'Variety'}</legend>
            <div className="divide-y divide-line">
              {selectedCake.flavours.map(f => (
                <button key={f.key} type="button" aria-pressed={selectedFlavourKey === f.key} onClick={() => setSelectedFlavourKey(f.key)} className={row}>
                  {mark(selectedFlavourKey === f.key, 'rounded-full')}<span className="flex-1 min-w-0 wrap-anywhere">{f.key}</span><span className="text-muted">{f.extra > 0 ? `+${formatPrice(f.extra)}` : 'Included'}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {extras(isCake ? 'Toppings' : 'Garnishes', selectedCake.toppings, selectedToppings, toggleTopping)}
          {extras(isCake ? 'Candles and extras' : 'Gifting', selectedCake.addOns, selectedAddOns, toggleAddOn)}

          <div className="action-bar">
            <div aria-live="polite">
              {toastMessage && (
                <div className={`mb-3 ${toastMessage.type === 'success' ? 'notice-ok' : 'notice-error'} py-2.5! flex items-center justify-between gap-3`}>
                  <span>{toastMessage.text}</span>
                  <button onClick={() => setCurrentScreen('cart')} className="min-h-11 font-bold underline underline-offset-4 whitespace-nowrap">View cart</button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Stepper qty={qty} label={selectedCake.name} onChange={q => setQty(Math.max(1, q))} />
              <button onClick={handleAddToCart} className="btn-primary flex-1">Add to cart, {formatPrice(lineTotal)}</button>
            </div>
          </div>

          <dl className="grid sm:grid-cols-[auto_1fr] gap-x-6 sm:gap-y-2 text-muted border-t border-line pt-5">
            {([
              ['Collect from', `${selectedCollege.pickupPoint}, ${SUPPORT.pickupHours}`],
              ['Order by', '6 PM the day before pickup'],
              ...(orderCharge > 0 ? [[CHARGE_LABEL, `${formatPrice(orderCharge)} for the whole order, added in your cart`]] : []),
              ...(isCake ? [['Name on cake', 'Add up to 45 characters at checkout']] : []),
              ['Allergies', <>Ask us about ingredients before you order: <a className="whitespace-nowrap text-berry font-semibold underline underline-offset-4" href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`}>{SUPPORT.phone}</a></>],
              ['Cart limit', `3 different items in one order (${cart.length} in your cart)`]
            ] as [string, React.ReactNode][]).map(([term, text]) => (
              <React.Fragment key={term}><dt className="font-semibold text-ink">{term}</dt><dd className="mb-2.5 sm:mb-0">{text}</dd></React.Fragment>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
};
