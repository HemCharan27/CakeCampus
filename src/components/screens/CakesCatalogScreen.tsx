import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Search, X } from 'lucide-react';
import { CakeCard } from '../common/CakeCard';
import { DietaryBadge } from '../common/DietaryBadge';
import { MenuStatus } from '../common/MenuStatus';
import { searchMenu } from '../../menuSearch';

// Kept while the site is open, so the choice is still there after looking at a cake
let lastDietary: 'all' | 'eggless' | 'egg' = 'all';

export const CakesCatalogScreen: React.FC = () => {
  const { cakes: allCakes, catalogSection, setCatalogSection, searchQuery, setSearchQuery, selectedCategory, setSelectedCategory } = useApp();
  const [dietaryFilter, setDietary] = useState(lastDietary);
  const setDietaryFilter = (value: typeof lastDietary) => { lastDietary = value; setDietary(value); };

  // The admin screen loads hidden items into the same list
  const cakes = allCakes.filter(c => c.isAvailable !== false);
  const hasBiscuits = cakes.some(c => c.itemType === 'biscuit');
  const sectionItems = cakes.filter(c => (c.itemType === 'biscuit') === (hasBiscuits && catalogSection === 'biscuits'));
  const categories = ['All', ...new Set(sectionItems.map(c => c.category).filter((c): c is string => !!c))];

  // A search looks through the whole menu, cakes and biscuits together
  const q = searchQuery.trim();
  const items = (q ? searchMenu(cakes, q) : sectionItems.filter(c => selectedCategory === 'All' || c.category?.toLowerCase() === selectedCategory.toLowerCase()))
    .filter(c => dietaryFilter === 'all' || (c.dietary || 'eggless') === dietaryFilter);

  const chooseSection = (section: 'cakes' | 'biscuits') => { setCatalogSection(section); setSelectedCategory('All'); };
  const clearFilters = () => { setSearchQuery(''); setSelectedCategory('All'); setDietaryFilter('all'); };

  return (
    <div className="max-w-7xl mx-auto px-2.5 sm:px-8 pt-2 md:pt-6 pb-44 md:pb-20">
      <div className="panel p-5 pb-2 md:p-8 md:pb-4">
      <div className="md:flex md:items-end md:justify-between md:gap-8">
        {!hasBiscuits ? <h1 className="min-h-11 font-serif text-4xl md:text-5xl">Cakes</h1> : <div role="group" aria-label="Cakes or biscuits" className="flex flex-wrap gap-x-6">
          <h1 className="sr-only">Menu</h1>
          {(['cakes', 'biscuits'] as const).map(s => (
            <button key={s} onClick={() => chooseSection(s)} aria-pressed={catalogSection === s} className={`min-h-11 font-serif text-4xl md:text-5xl ${catalogSection === s ? '' : 'text-muted hover:text-ink'}`}>
              {s === 'cakes' ? 'Cakes' : 'Biscuits'}
            </button>
          ))}
        </div>}
        <label className="relative block mt-4 md:mt-0 md:w-96">
          <span className="sr-only">Search the menu</span>
          <Search className="w-5 h-5 text-muted absolute left-5 top-1/2 -translate-y-1/2" />
          <input type="search" placeholder="Search the menu" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="field pl-13! rounded-full!" />
        </label>
      </div>

      <div className="mt-4 md:mt-7 flex flex-col md:flex-row md:justify-between gap-1 md:gap-6">
        {q ? (
          <p role="status" className="min-h-11 flex items-center font-semibold">{items.length} result{items.length !== 1 && 's'} for “{q}”</p>
        ) : (
          <div role="group" aria-label="Category" className="flex gap-6 overflow-x-auto no-scrollbar -mx-5 px-5 md:mx-0 md:px-0">
            {categories.map(name => {
              const active = selectedCategory.toLowerCase() === name.toLowerCase();
              return <button key={name} onClick={() => setSelectedCategory(name)} aria-pressed={active} className={`min-h-11 min-w-11 shrink-0 text-left whitespace-nowrap ${active ? 'font-bold text-berry underline underline-offset-8 decoration-2' : 'text-muted hover:text-ink'}`}>{name}</button>;
            })}
          </div>
        )}
        <div className="flex gap-6 md:shrink-0" role="group" aria-label="Veg or non-veg">
          {([['eggless', 'Veg (eggless)'], ['egg', 'Non-veg (egg)']] as const).map(([value, label]) => {
            const active = dietaryFilter === value;
            return (
              <button key={value} onClick={() => setDietaryFilter(active ? 'all' : value)} aria-pressed={active} className={`min-h-11 inline-flex items-center gap-1.5 rounded-full ${active ? 'bg-cream px-3 -mx-3' : ''}`}>
                <DietaryBadge dietary={value}>{label}</DietaryBadge>
                {active && <X className="w-4 h-4" />}
              </button>
            );
          })}
        </div>
      </div>
      </div>

      <div className="mt-4 md:mt-8 min-h-[50dvh]">
        {cakes.length === 0 ? (
          <MenuStatus />
        ) : items.length === 0 ? (
          <div className="panel py-16 px-5 text-center space-y-4">
            <p className="font-serif text-2xl">{q ? 'No item matches that search' : 'Nothing matches those filters'}</p>
            <button onClick={clearFilters} className="btn-line">{q ? 'See the whole menu' : 'Clear filters'}</button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-8">
            {items.map(item => <CakeCard key={item.id || item._id} item={item} />)}
          </div>
        )}
      </div>
    </div>
  );
};
