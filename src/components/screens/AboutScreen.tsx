import React from 'react';
import { useApp } from '../../context/AppContext';
import { SUPPORT } from '../../config';
import { PageHead } from '../common/PageHead';
import { CakeSlice, Clock, MapPin } from 'lucide-react';

export const AboutScreen: React.FC = () => {
  const { setCurrentScreen, selectedCollege, cakes } = useApp();
  const menu = cakes.filter(c => c.isAvailable !== false);
  const eggless = menu.filter(c => c.dietary !== 'egg').length;

  return (
    <>
      <PageHead title="About" onBack={() => setCurrentScreen('home')} backLabel="Back to home" />
      <div className="page px-2.5! sm:px-8! pt-2! pb-40! md:pb-12! grid md:grid-cols-2 gap-4 md:gap-8 items-start">
        <div className="tilt panel p-2.5 md:p-4 md:sticky md:top-28"><img src="/hero_cake.jpg" alt="Chocolate layer cake with strawberries" className="w-full aspect-square object-cover object-[70%_50%] rounded-[1.25rem]" /></div>
        <div className="panel p-5 md:p-9 space-y-6">
          <div>
            <h2 className="font-serif text-4xl md:text-6xl leading-[1.08]">A bakery that comes to campus</h2>
            <p className="text-muted mt-3">Birthdays, results day, farewells: students shouldn’t have to cross the city for a good cake. CakeCampus takes your order online and brings it to one pickup point on your campus.</p>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {([
              [Clock, 'Made to order', 'Every order is prepared for its pickup date. That’s why we ask you to order by 6 PM the day before.'],
              [CakeSlice, 'Yours to change', 'Choose the size, flavour, toppings and candles, then add a name or message to the cake.'],
              [MapPin, 'Easy to collect', `Come to ${selectedCollege.pickupPoint} between ${SUPPORT.pickupHours} with your order ID.`]
            ] as const).map(([Icon, title, text]) => (
              <li key={title} className="py-4 flex gap-3.5">
                <Icon className="w-6 h-6 text-berry shrink-0" />
                <div><h3 className="font-serif text-xl">{title}</h3><p className="text-muted">{text}</p></div>
              </li>
            ))}
          </ul>
          {menu.length > 0 && <p>The menu has <strong>{menu.length} {menu.length === 1 ? 'item' : 'items'}</strong>, and <strong>{eggless || 'none'}</strong> of them {eggless === 1 ? 'is' : 'are'} eggless. You collect at <strong>{selectedCollege.pickupPoint}</strong>, <strong>{selectedCollege.name} ({selectedCollege.code})</strong>.</p>}
          <button onClick={() => setCurrentScreen('catalog')} className="btn-primary w-full md:w-auto">See the menu</button>
        </div>
      </div>
    </>
  );
};
