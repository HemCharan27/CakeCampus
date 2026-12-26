import React from 'react';
import { useApp } from '../../context/AppContext';
import { SUPPORT } from '../../config';

export const AboutScreen: React.FC = () => {
  const { setCurrentScreen, selectedCollege, cakes, colleges } = useApp();
  const menu = cakes.filter(c => c.isAvailable !== false);
  const eggless = menu.filter(c => c.dietary !== 'egg').length;

  return (
    <>
      <section className="bg-ink text-white">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-2 items-center">
          <div className="px-5 sm:px-8 py-14 lg:py-24 space-y-5 order-2 lg:order-1">
            <h1 className="font-serif text-4xl sm:text-6xl leading-[1.04]">A bakery that comes to campus</h1>
            <p className="text-lg text-white/80 max-w-lg">Birthdays, results day, farewells: students shouldn’t have to cross the city for a good cake. CakeCampus takes your order online and brings it to one pickup point on your campus.</p>
          </div>
          <img src="/hero_cake.jpg" alt="Chocolate layer cake with strawberries" className="w-full h-72 sm:h-96 lg:h-full object-cover object-[45%_50%] order-1 lg:order-2" />
        </div>
      </section>

      <section className="page">
        <div className="grid grid-cols-3 gap-5 border-b border-line pb-10 mb-12">
          {[[menu.length, 'items on the menu'], [eggless, 'of them eggless'], [colleges.length, 'campuses']].map(([n, label]) => (
            <p key={label}><span className="block font-serif text-4xl sm:text-6xl text-berry">{n}</span><span className="text-muted">{label}</span></p>
          ))}
        </div>
        <div className="grid md:grid-cols-3 gap-10">
          {[
            ['Made to order', 'Every order is prepared for its pickup date. That’s why we ask you to order by 6 PM the day before.'],
            ['Yours to change', 'Choose the size, flavour, toppings and candles, then add a name or message to the cake.'],
            ['Easy to collect', `Come to ${selectedCollege?.pickupPoint || 'CakeCampus Point'} between ${SUPPORT.pickupHours} with your order ID.`]
          ].map(([title, text]) => (
            <div key={title}>
              <h2 className="font-serif text-2xl mb-2">{title}</h2>
              <p className="text-muted">{text}</p>
            </div>
          ))}
        </div>
        <button onClick={() => setCurrentScreen('catalog')} className="btn-primary mt-12">See the menu</button>
      </section>
    </>
  );
};
