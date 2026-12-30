import React from 'react';
import { useApp } from '../../context/AppContext';
import { ChevronRight, PackageCheck } from 'lucide-react';
import { CakeCard } from '../common/CakeCard';
import { MenuStatus } from '../common/MenuStatus';
import { CakeItem } from '../../types';
import { STATUS_LABELS } from './OrderTrackScreen';

export const HomeScreen: React.FC = () => {
  const { setCurrentScreen, cakes: allCakes, selectedCollege, customerOrders, setTrackingOrderId, setCatalogSection, setSelectedCategory, setSearchQuery } = useApp();
  const pickupPoint = selectedCollege?.pickupPoint || 'CakeCampus Point';
  const menu = allCakes.filter(c => c.isAvailable !== false);
  const cakes = menu.filter(c => c.itemType !== 'biscuit');
  const biscuits = menu.filter(c => c.itemType === 'biscuit');
  const activeOrder = customerOrders.find(o => !['COMPLETED', 'CANCELLED'].includes(o.status));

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

  // Phones swipe sideways through a shelf; computers show it as rows
  const shelf = (title: string, items: CakeItem[], section: 'cakes' | 'biscuits') => items.length > 0 && (
    <section>
      <div className="flex items-center justify-between gap-4 mb-2 md:mb-4">
        <h2 className="text-xl md:text-2xl font-bold">{title}</h2>
        <button onClick={() => openMenu(section)} aria-label={`See all ${title.toLowerCase()}`} className="min-h-11 flex items-center font-semibold text-berry">See all {items.length}<ChevronRight className="w-5 h-5" /></button>
      </div>
      <div className="flex gap-3 overflow-x-auto no-scrollbar snap-x scroll-px-4 -mx-4 px-4 py-1 md:grid md:grid-cols-4 lg:grid-cols-5 md:gap-x-5 md:gap-y-8 md:mx-0 md:px-0">
        {items.slice(0, 10).map(item => <CakeCard key={item.id || item._id} item={item} className="w-36 shrink-0 snap-start md:w-auto" />)}
      </div>
    </section>
  );

  return (
    <div className="page space-y-8 md:space-y-12">
      {activeOrder && (
        <button onClick={() => { setTrackingOrderId(activeOrder.orderId); setCurrentScreen('track'); }} className="w-full p-3 rounded-2xl bg-cream text-left flex items-center gap-3">
          <PackageCheck className="w-6 h-6 text-berry shrink-0" />
          <span className="flex-1 min-w-0"><span className="block font-bold">{STATUS_LABELS[activeOrder.status]}</span><span className="block text-sm text-cocoa truncate">Order {activeOrder.orderId}</span></span>
          <span className="font-semibold text-berry flex items-center">View<ChevronRight className="w-5 h-5" /></span>
        </button>
      )}

      <section className="relative h-44 sm:h-56 md:h-72 rounded-2xl overflow-hidden bg-ink text-white flex flex-col justify-center">
        <img src="/hero_cake.jpg" alt="" className="absolute right-0 h-full w-3/4 md:w-3/5 object-cover object-[80%_40%] md:object-[60%_30%]" />
        <div className="absolute inset-0 bg-linear-to-r from-ink from-30% via-ink/60 to-ink/0" />
        <div className="relative pl-5 md:pl-12 w-[62%] max-w-md space-y-3 md:space-y-5">
          <h1 className="font-serif text-[1.7rem] md:text-5xl leading-[1.05]">Order today, celebrate tomorrow</h1>
          <button onClick={() => openMenu()} className="btn-primary min-h-11!">See the menu</button>
        </div>
      </section>

      {menu.length === 0 && <MenuStatus />}

      {tiles.length > 0 && (
        <section>
          <h2 className="text-xl md:text-2xl font-bold mb-3 md:mb-4">Shop by type</h2>
          <div className="grid grid-cols-4 md:grid-cols-8 gap-x-3 gap-y-4 md:gap-x-5">
            {tiles.map(({ name, image, open }) => (
              <button key={name} onClick={open} className="flex flex-col items-center gap-1.5 text-center text-sm font-medium leading-tight rounded-2xl">
                <span className="w-full aspect-square rounded-2xl overflow-hidden bg-blush"><img src={image} alt="" loading="lazy" className="w-full h-full object-cover" /></span>
                {name}
              </button>
            ))}
          </div>
        </section>
      )}

      {shelf('Cakes', cakes, 'cakes')}
      {shelf('Biscuits and cookies', biscuits, 'biscuits')}

      <section>
        <h2 className="text-xl md:text-2xl font-bold mb-3 md:mb-5">How it works</h2>
        <ol className="grid md:grid-cols-3 gap-4 md:gap-8">
          {[
            ['Choose and add', 'Pick a size, or open an item to choose the flavour, toppings and candles.'],
            ['Order by 6 PM and pay by UPI', 'Pay with any UPI app, then send us the reference number and a screenshot.'],
            ['Collect it on campus', `Show your order ID at ${pickupPoint} on your pickup date.`]
          ].map(([title, text], i) => (
            <li key={title} className="flex gap-3">
              <span className="w-8 h-8 rounded-full bg-cream text-berry font-bold flex items-center justify-center shrink-0">{i + 1}</span>
              <div><h3 className="font-semibold">{title}</h3><p className="text-muted text-sm mt-0.5">{text}</p></div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
};
