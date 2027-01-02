import React, { useState } from 'react';
import { CHECKOUT_KEY, readStored, useApp, writeStored } from '../../context/AppContext';
import { ChevronRight, PackageCheck } from 'lucide-react';
import { HeroPhoto } from '../common/HeroPhoto';
import { IcedCake } from '../common/IcedCake';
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
    <section className="panel overflow-hidden grid md:grid-cols-[1.1fr_1fr] items-center">
      <IcedCake message={shown} />
      <div className="px-5 py-7 md:p-12">
        <h2 className="font-serif text-4xl md:text-6xl leading-[1.05]">Put their name on the cake</h2>
        <label className="block mt-5 md:mt-7"><span className="sr-only">Name or message for your cake</span>
          <input type="text" value={message} onChange={e => change(firstCharacters(e.target.value))} placeholder="Type a name or message" className="field" />
        </label>
        <p className="text-sm text-muted mt-3">{message.trim() ? 'We’ll fill this in for you at checkout.' : `Up to ${MESSAGE_LENGTH} characters.`}</p>
      </div>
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
  const wide = window.innerWidth >= 768;

  // Phones swipe sideways through a shelf; computers show it as a row
  const shelf = (title: string, items: CakeItem[], section: 'cakes' | 'biscuits') => items.length > 0 && (
    <section>
      <div className="flex items-end justify-between gap-4 mb-4 md:mb-7">
        <h2 className="font-serif text-3xl md:text-4xl">{title}</h2>
        <button onClick={() => openMenu(section)} aria-label={`See all ${title.toLowerCase()}`} className="min-h-11 font-semibold text-gold underline-offset-4 hover:underline whitespace-nowrap">See all</button>
      </div>
      <div className="flex gap-4 overflow-x-auto no-scrollbar snap-x scroll-px-5 -mx-5 px-5 pt-3 pb-12 -mb-12 md:overflow-visible md:grid md:grid-cols-3 md:gap-8 md:m-0 md:p-0">
        {items.slice(0, 6).map(item => <CakeCard key={item.id || item._id} item={item} className="shelf-card w-[78%] sm:w-72 shrink-0 snap-start md:w-auto" />)}
      </div>
    </section>
  );

  return (
    <>
      {/* The photo runs up behind the header and fades into the room behind the page */}
      <section className="relative -mt-20 md:-mt-26 min-h-[min(46rem,94dvh)] md:min-h-[min(56rem,100dvh)] short:min-h-0 flex items-end md:items-start">
        <HeroPhoto alt="A slice of chocolate strawberry cake being lifted, dripping with ganache" focus={wide ? [.5, .04] : [.74, 0]} className="hero-fade" />
        <div className="relative w-full max-w-7xl mx-auto px-5 sm:px-8 pb-8 md:pt-32 short:pt-24">
          <h1 className="font-serif text-[min(2.9rem,13vw)] md:text-[clamp(3.25rem,5.4vw,5.25rem)] leading-[1.02] max-w-[9em] md:max-w-[7em]">{headline}</h1>
          <p className="mt-3 md:mt-5 md:text-lg max-w-md">Order in the next {timeLeft} to collect {onPickupDay}.</p>
          <button onClick={() => openMenu()} className="btn-primary mt-5 md:mt-7 min-h-13! md:px-8">See the menu</button>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8 md:py-16 space-y-11 md:space-y-20">
        {activeOrder && (
          <button onClick={() => { setTrackingOrderId(activeOrder.orderId); setCurrentScreen('track'); }} className="panel tilt w-full p-4 text-left flex items-center gap-3.5">
            <PackageCheck className="w-6 h-6 text-gold shrink-0" />
            <span className="flex-1 min-w-0"><span className="block font-bold">{STATUS_LABELS[activeOrder.status]}</span><span className="block text-sm text-muted truncate">Order {activeOrder.orderId}</span></span>
            <ChevronRight className="w-5 h-5 text-gold" /><span className="sr-only">View order</span>
          </button>
        )}

        {menu.length === 0 && <MenuStatus />}

        {tiles.length > 0 && (
          <section aria-label="Types of cake">
            <div className="flex items-start gap-3 md:gap-5 overflow-x-auto md:overflow-visible md:flex-wrap no-scrollbar -mx-5 px-5 pt-3 pb-10 -mb-10 md:mx-0 md:px-0">
              {tiles.map(({ name, image, open }) => (
                <button key={name} onClick={open} className="tilt panel group relative overflow-hidden w-34 md:w-0 md:min-w-36 md:flex-1 aspect-4/5 shrink-0 text-left font-semibold leading-tight focus-visible:-outline-offset-2!">
                  <img src={image} alt="" loading="lazy" className="photo absolute inset-0 w-full h-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 px-3.5 pt-12 pb-3.5 bg-linear-to-t from-black/85 via-black/60 to-transparent text-white">{name}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {shelf('Cakes', cakes, 'cakes')}
        {cakes.length > 0 && <NameOnCake />}
        {shelf('Biscuits and cookies', biscuits, 'biscuits')}

        <section>
          <h2 className="font-serif text-3xl md:text-4xl mb-4 md:mb-7">How it works</h2>
          <ol className="panel grid md:grid-cols-3 gap-7 md:gap-10 p-5 md:p-9">
            {[
              ['Choose your cake', 'Pick the size, flavour, toppings and candles.'],
              ['Pay online before 6 PM', 'Use any UPI app or a card. Your order is confirmed right away.'],
              ['Collect it on campus', `Show your order ID at ${pickupPoint}.`]
            ].map(([title, text], i) => (
              <li key={title} className="flex gap-4"><span className="font-serif text-4xl text-gold leading-none w-7 shrink-0">{i + 1}</span><div><h3 className="font-semibold text-lg">{title}</h3><p className="text-muted">{text}</p></div></li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
};
