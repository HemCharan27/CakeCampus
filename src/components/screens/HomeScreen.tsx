import React from 'react';
import { useApp } from '../../context/AppContext';
import { ArrowRight } from 'lucide-react';
import { CakeCard } from '../common/CakeCard';
import { MenuStatus } from '../common/MenuStatus';

export const HomeScreen: React.FC = () => {
  const { setCurrentScreen, cakes: allCakes, selectedCollege, setCatalogSection, setSelectedCategory, setSearchQuery } = useApp();
  const pickupPoint = selectedCollege?.pickupPoint || 'CakeCampus Point';
  const cakes = allCakes.filter(c => c.isAvailable !== false);

  // One tile per category, using a real item's photo
  const categories = [...new Map(
    cakes.filter(c => c.itemType !== 'biscuit' && c.category).map(c => [c.category!, c])
  ).entries()].slice(0, 5);
  const biscuit = cakes.find(c => c.itemType === 'biscuit');

  const openMenu = (section: 'cakes' | 'biscuits' = 'cakes', category = 'All') => {
    setCatalogSection(section);
    setSelectedCategory(category);
    setSearchQuery('');
    setCurrentScreen('catalog');
  };

  return (
    <>
      <section className="relative bg-ink text-white overflow-hidden">
        <div className="relative h-72 sm:h-96 lg:absolute lg:h-auto lg:inset-y-0 lg:right-0 lg:w-[64%]">
          <img src="/hero_cake.jpg" alt="A slice of chocolate strawberry cake being lifted, dripping with ganache" className="w-full h-full object-cover object-[60%_45%]" />
          <div className="absolute -inset-px bg-linear-to-t from-ink via-ink/0 to-ink/0 lg:bg-linear-to-r lg:from-ink lg:via-ink/25 lg:to-ink/0" />
        </div>
        <div className="relative max-w-6xl mx-auto px-5 sm:px-8 pb-14 pt-4 lg:py-28 xl:py-36">
          <div className="lg:w-[46%] space-y-6">
            <h1 className="font-serif text-5xl sm:text-6xl xl:text-7xl leading-[1.02]">Order today, celebrate tomorrow</h1>
            <p className="text-lg text-white/80 max-w-md">
              Choose your size, flavour and toppings by 6 PM. Collect it the next day at {pickupPoint}.
            </p>
            <button onClick={() => openMenu()} className="btn-primary min-h-14! px-8! text-lg!">
              See the menu <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </section>

      <section className="page">
        <div className="flex items-end justify-between gap-4 mb-8">
          <h2 className="font-serif text-3xl sm:text-4xl">Campus favourites</h2>
          <button onClick={() => openMenu()} className="font-semibold text-berry hover:underline underline-offset-4 whitespace-nowrap">{cakes.length ? `All ${cakes.length} items` : 'See all'}</button>
        </div>
        {cakes.length === 0 && <MenuStatus />}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-12">
          {cakes.slice(0, 6).map(item => <CakeCard key={item.id || item._id} item={item} />)}
        </div>
      </section>

      {cakes.length > 0 && <section className="bg-blush">
        <div className="page">
          <h2 className="font-serif text-3xl sm:text-4xl mb-8">Find your kind of cake</h2>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {[
              ...categories.map(([name, cake]) => ({ name, image: cake.images[0], open: () => openMenu('cakes', name) })),
              ...(biscuit ? [{ name: 'Biscuits and cookies', image: biscuit.images[0], open: () => openMenu('biscuits') }] : [])
            ].map(({ name, image, open }) => (
              <button key={name} onClick={open} className="group relative aspect-4/3 rounded-2xl overflow-hidden text-left bg-cocoa">
                <img src={image} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover group-hover:scale-104 transition-transform duration-700" />
                <span className="absolute inset-0 bg-linear-to-t from-ink/90 via-ink/25 to-ink/0" />
                <span className="absolute inset-x-4 bottom-4 sm:inset-x-6 sm:bottom-5 font-serif text-xl sm:text-2xl text-white leading-tight">{name}</span>
              </button>
            ))}
          </div>
        </div>
      </section>}

      <section className="page">
        <h2 className="font-serif text-3xl sm:text-4xl mb-10">How it works</h2>
        <ol className="grid md:grid-cols-3 gap-10">
          {[
            ['Make it yours', 'Pick a cake, then the size, flavour, toppings and candles. Add a name or message at checkout.'],
            ['Order by 6 PM and pay by UPI', 'Scan the QR code, then send us the UPI reference number and a screenshot.'],
            ['Collect it on campus', `Show your order ID at ${pickupPoint} on your pickup date.`]
          ].map(([title, text], i) => (
            <li key={title} className="border-t-2 border-ink pt-5">
              <h3 className="font-serif text-2xl mb-2">{i + 1}. {title}</h3>
              <p className="text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
};
