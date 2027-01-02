import React, { useState } from 'react';
import { CHECKOUT_KEY, readStored, useApp, writeStored } from '../../context/AppContext';
import { ChevronRight, PackageCheck } from 'lucide-react';
import { Cake3D } from '../common/Cake3D';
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
    <section className="panel px-5 pt-9 pb-9 md:p-14 grid md:grid-cols-2 gap-8 md:gap-14 items-center">
      <Cake3D message={shown} />
      <div>
        <h2 className="font-serif text-4xl md:text-6xl leading-[1.05]">Put their name on the cake</h2>
        <label className="block mt-5 md:mt-7"><span className="sr-only">Name or message for your cake</span>
          <input type="text" value={message} onChange={e => change(firstCharacters(e.target.value))} placeholder="Type a name or message" className="field rounded-full! px-6!" />
        </label>
        <p className="text-sm text-muted mt-3 px-6">{message.trim() ? 'We’ll fill this in for you at checkout.' : `Up to ${MESSAGE_LENGTH} characters.`}</p>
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

  // Phones swipe sideways through a shelf; computers show it as a row
  const shelf = (title: string, items: CakeItem[], section: 'cakes' | 'biscuits') => items.length > 0 && (
    <section>
      <div className="flex items-end justify-between gap-4 mb-4 md:mb-7">
        <h2 className="title-glass text-3xl md:text-4xl">{title}</h2>
        <button onClick={() => openMenu(section)} aria-label={`See all ${title.toLowerCase()}`} className="btn-line text-berry! min-h-11! whitespace-nowrap">See all</button>
      </div>
      <div className="flex gap-4 overflow-x-auto no-scrollbar snap-x scroll-px-5 -mx-5 px-5 pt-3 pb-12 -mb-12 md:overflow-visible md:grid md:grid-cols-3 md:gap-8 md:m-0 md:p-0">
        {items.slice(0, 6).map(item => <CakeCard key={item.id || item._id} item={item} className="shelf-card w-[78%] sm:w-72 shrink-0 snap-start md:w-auto" />)}
      </div>
    </section>
  );

  return (
    <>
      <section className="stage px-2.5 md:px-8 pt-1 md:pt-3">
        <div className="sway max-w-7xl mx-auto relative min-h-[min(36rem,80dvh)] md:min-h-[min(38rem,80dvh)] short:min-h-0 flex items-end">
          <img src="/hero_cake.jpg" alt="A slice of chocolate strawberry cake being lifted, dripping with ganache" className="absolute inset-0 w-full h-full rounded-[2rem] md:rounded-[3rem] object-cover object-[72%_0%] md:object-[50%_38%] shadow-[inset_0_0_0_2px_white,0_40px_60px_-24px_rgb(58_20_20/0.6)]" />
          <i aria-hidden className="pearl pearl-berry absolute w-16 md:w-28 right-5 md:right-16 -top-5 md:-top-8 [transform:translateZ(90px)]" />
          <i aria-hidden className="pearl pearl-cream absolute w-9 md:w-16 right-3 md:-right-4 top-16 md:top-32 [transform:translateZ(130px)]" />
          <i aria-hidden className="pearl pearl-choc absolute w-11 md:w-20 right-6 md:right-40 bottom-[46%] md:-bottom-8 [transform:translateZ(110px)]" />
          <div className="glass-bar relative w-full md:max-w-xl m-3 md:m-10 rounded-[1.75rem] md:rounded-[2.5rem] p-5 md:p-10 [transform:translateZ(45px)]">
            <h1 className="font-serif text-[min(2.5rem,12vw)] md:text-7xl short:md:text-5xl leading-[1.02]">{headline}</h1>
            <p className="mt-2.5 md:mt-4 md:text-lg">Order in the next {timeLeft} to collect {onPickupDay}.</p>
            <button onClick={() => openMenu()} className="btn-primary mt-4 md:mt-6 md:min-h-14 md:px-8">See the menu</button>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8 md:py-16 space-y-11 md:space-y-20">
        {activeOrder && (
          <button onClick={() => { setTrackingOrderId(activeOrder.orderId); setCurrentScreen('track'); }} className="panel tilt w-full p-4 text-left flex items-center gap-3.5">
            <PackageCheck className="w-6 h-6 text-berry shrink-0" />
            <span className="flex-1 min-w-0"><span className="block font-bold">{STATUS_LABELS[activeOrder.status]}</span><span className="block text-sm text-cocoa truncate">Order {activeOrder.orderId}</span></span>
            <ChevronRight className="w-5 h-5 text-berry" /><span className="sr-only">View order</span>
          </button>
        )}

        {menu.length === 0 && <MenuStatus />}

        {tiles.length > 0 && (
          <section aria-label="Types of cake">
            <div className="flex items-start gap-3 md:gap-7 overflow-x-auto md:overflow-visible md:flex-wrap no-scrollbar -mx-5 px-5 pt-3 pb-10 -mb-10 md:mx-0 md:px-1 md:justify-center">
              {tiles.map(({ name, image, open }) => (
                <button key={name} onClick={open} className="tilt glass w-27 md:w-40 self-stretch shrink-0 text-center text-sm md:text-base font-semibold leading-tight rounded-[1.75rem] p-2.5 pb-3.5 md:p-3 md:pb-4 flex flex-col items-center">
                  <span className="block w-full aspect-square rounded-full overflow-hidden bg-blush mb-2 md:mb-3 shadow-[0_12px_16px_-8px_rgb(58_34_28/0.5)]"><img src={image} alt="" loading="lazy" className="w-full h-full object-cover" /></span>
                  {name}
                </button>
              ))}
            </div>
          </section>
        )}

        {shelf('Cakes', cakes, 'cakes')}
        {cakes.length > 0 && <NameOnCake />}
        {shelf('Biscuits and cookies', biscuits, 'biscuits')}

        <section>
          <h2 className="title-glass text-3xl md:text-4xl mb-4 md:mb-7">How it works</h2>
          <ol className="grid md:grid-cols-3 gap-4 md:gap-8">
            {[
              ['Choose your cake', 'Pick the size, flavour, toppings and candles.'],
              ['Pay online before 6 PM', 'Use any UPI app or a card. Your order is confirmed right away.'],
              ['Collect it on campus', `Show your order ID at ${pickupPoint}.`]
            ].map(([title, text], i) => (
              <li key={title} className="panel tilt p-5 md:p-7 flex md:block gap-4"><span className="berry w-11 h-11 shrink-0 rounded-full font-serif text-2xl flex items-center justify-center md:mb-4">{i + 1}</span><div><h3 className="font-semibold text-lg">{title}</h3><p className="text-muted">{text}</p></div></li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
};
