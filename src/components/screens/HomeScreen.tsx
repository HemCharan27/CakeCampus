import React, { useState } from 'react';
import { CHECKOUT_KEY, readStored, useApp, writeStored } from '../../context/AppContext';
import { ChevronRight, PackageCheck } from 'lucide-react';
import { CakeCard } from '../common/CakeCard';
import { MenuStatus } from '../common/MenuStatus';
import { CakeItem } from '../../types';
import { DateTime } from 'luxon';
import { useDeadline } from '../common/useDeadline';
import { firstCharacters, MESSAGE_LENGTH } from './CheckoutScreen';
import { STATUS_LABELS } from './OrderTrackScreen';

/** Try a name on a cake. What is typed is kept with the checkout details, so it is already filled in there. */
const NameOnCake: React.FC = () => {
  const [message, setMessage] = useState<string>(() => readStored(CHECKOUT_KEY)?.form?.cakeMessage || '');
  const change = (text: string) => {
    setMessage(text);
    const saved = readStored(CHECKOUT_KEY);
    writeStored(CHECKOUT_KEY, { ...saved, form: { ...saved?.form, cakeMessage: text } });
  };
  const shown = message.trim() || 'Happy birthday, Meera';
  return (
    <section className="rounded-3xl bg-cream px-5 py-9 md:py-16 text-center">
      <h2 className="font-semibold text-lg">Put their name on the cake</h2>
      <p aria-hidden className={`font-serif text-berry leading-[1.05] my-6 md:my-9 min-h-[2.1em] flex items-center justify-center text-balance wrap-anywhere ${shown.length > 24 ? 'text-4xl md:text-6xl' : 'text-5xl md:text-8xl'}`}>{shown}</p>
      <label className="block max-w-md mx-auto"><span className="sr-only">Name or message for your cake</span>
        <input type="text" value={message} onChange={e => change(firstCharacters(e.target.value))} placeholder="Type a name or message" className="field text-center rounded-full!" />
      </label>
      <p className="text-sm text-cocoa mt-3">{message.trim() ? 'We’ll fill this in for you at checkout.' : `Up to ${MESSAGE_LENGTH} characters.`}</p>
    </section>
  );
};

export const HomeScreen: React.FC = () => {
  const { setCurrentScreen, cakes: allCakes, selectedCollege, customerOrders, setTrackingOrderId, setCatalogSection, setSelectedCategory, setSearchQuery } = useApp();
  const pickupPoint = `${selectedCollege.pickupPoint}, ${selectedCollege.code}`;
  const menu = allCakes.filter(c => c.isAvailable !== false);
  const cakes = menu.filter(c => c.itemType !== 'biscuit');
  const biscuits = menu.filter(c => c.itemType === 'biscuit');
  // An order that was never paid is over once its pickup date has passed
  const today = DateTime.now().setZone('Asia/Kolkata').toFormat('yyyy-MM-dd');
  const activeOrder = customerOrders.find(o => !['COMPLETED', 'CANCELLED'].includes(o.status) &&
    !(['PAYMENT_PENDING', 'PAYMENT_REJECTED'].includes(o.status) && o.pickupDate.slice(0, 10) < today));

  const openMenu = (section: 'cakes' | 'biscuits' = 'cakes', category = 'All') => {
    setCatalogSection(section);
    setSelectedCategory(category);
    setSearchQuery('');
    setCurrentScreen('catalog');
  };

  // One tile per category, using a real item's photo
  const categories = [...new Map(cakes.filter(c => c.category).map(c => [c.category!, c])).entries()].slice(0, 7);
  const tiles = [
    ...categories.map(([name, cake]) => ({ name, image: cake.images[0], open: () => openMenu('cakes', name) })),
    ...(biscuits.length ? [{ name: 'Biscuits and cookies', image: biscuits[0].images[0], open: () => openMenu('biscuits') }] : [])
  ];

  const { onPickupDay, timeLeft, headline } = useDeadline();

  // Phones swipe sideways through a shelf; computers show it as a row
  const shelf = (title: string, items: CakeItem[], section: 'cakes' | 'biscuits') => items.length > 0 && (
    <section>
      <div className="flex items-end justify-between gap-4 mb-4 md:mb-7">
        <h2 className="font-serif text-3xl md:text-4xl">{title}</h2>
        <button onClick={() => openMenu(section)} aria-label={`See all ${title.toLowerCase()}`} className="min-h-11 flex items-center font-semibold text-berry whitespace-nowrap">See all</button>
      </div>
      <div className="flex gap-4 overflow-x-auto no-scrollbar snap-x scroll-px-5 -mx-5 px-5 py-1 md:grid md:grid-cols-3 md:gap-8 md:mx-0 md:px-0">
        {items.slice(0, 6).map(item => <CakeCard key={item.id || item._id} item={item} className="w-[78%] sm:w-72 shrink-0 snap-start md:w-auto" />)}
      </div>
    </section>
  );

  return (
    <>
      <section className="relative min-h-[min(33rem,78dvh)] md:min-h-[min(34rem,78dvh)] overflow-hidden bg-ink text-white flex flex-col justify-end">
        <img src="/hero_cake.jpg" alt="A slice of chocolate strawberry cake being lifted, dripping with ganache" className="absolute inset-x-0 top-0 w-full h-[78%] md:h-full object-cover object-[72%_50%] md:object-[50%_38%]" />
        <div className="absolute inset-0 bg-linear-to-t from-ink from-24% via-ink/45 via-48% to-ink/0 to-70% md:from-0% md:via-50% md:to-100% md:bg-linear-to-r md:from-ink/85 md:via-ink/20 short:bg-ink/40" />
        <div className="relative w-full max-w-7xl mx-auto px-5 sm:px-8 pt-7 pb-7 md:pb-20 short:pb-7">
          <h1 className="font-serif text-[min(2.6rem,13vw)] md:text-7xl short:md:text-5xl leading-[1.02] max-w-xl">{headline}</h1>
          <p className="mt-2.5 md:mt-4 md:text-lg text-white/90">Order in the next {timeLeft} to collect {onPickupDay}.</p>
          <button onClick={() => openMenu()} className="btn-primary mt-4 md:mt-6 md:min-h-14 md:px-8">See the menu</button>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8 md:py-16 space-y-11 md:space-y-20">
        {activeOrder && (
          <button onClick={() => { setTrackingOrderId(activeOrder.orderId); setCurrentScreen('track'); }} className="w-full p-4 rounded-3xl bg-cream text-left flex items-center gap-3.5">
            <PackageCheck className="w-6 h-6 text-berry shrink-0" />
            <span className="flex-1 min-w-0"><span className="block font-bold">{STATUS_LABELS[activeOrder.status]}</span><span className="block text-sm text-cocoa truncate">Order {activeOrder.orderId}</span></span>
            <ChevronRight className="w-5 h-5 text-berry" /><span className="sr-only">View order</span>
          </button>
        )}

        {menu.length === 0 && <MenuStatus />}

        {tiles.length > 0 && (
          <section aria-label="Types of cake">
            <div className="flex items-start gap-5 md:gap-10 overflow-x-auto no-scrollbar -mx-5 px-5 py-1 md:mx-0 md:px-1 md:justify-center">
              {tiles.map(({ name, image, open }) => (
                <button key={name} onClick={open} className="w-20 md:w-32 shrink-0 text-center text-sm md:text-base font-medium leading-tight rounded-2xl">
                  <span className="block w-full aspect-square rounded-full overflow-hidden bg-blush mb-2 md:mb-3"><img src={image} alt="" loading="lazy" className="w-full h-full object-cover" /></span>
                  {name}
                </button>
              ))}
            </div>
          </section>
        )}

        {shelf('Cakes', cakes, 'cakes')}
        {cakes.length > 0 && <NameOnCake />}
        {shelf('Biscuits and cookies', biscuits, 'biscuits')}

        <section className="rounded-3xl bg-blush px-5 py-7 md:p-12">
          <h2 className="font-serif text-3xl md:text-4xl mb-5 md:mb-8">How it works</h2>
          <ol className="grid md:grid-cols-3 gap-5 md:gap-10">
            {[
              ['Choose your cake', 'Pick the size, flavour, toppings and candles.'],
              ['Pay online before 6 PM', 'Use any UPI app or a card. Your order is confirmed right away.'],
              ['Collect it on campus', `Show your order ID at ${pickupPoint}.`]
            ].map(([title, text], i) => (
              <li key={title} className="flex gap-4"><span className="font-serif text-3xl text-berry leading-none w-6">{i + 1}</span><div><h3 className="font-semibold">{title}</h3><p className="text-muted">{text}</p></div></li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
};
