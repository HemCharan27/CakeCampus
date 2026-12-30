import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { X } from 'lucide-react';
import { CakeCard } from '../common/CakeCard';
import { DietaryBadge } from '../common/DietaryBadge';
import { MenuStatus } from '../common/MenuStatus';

export const CakesCatalogScreen: React.FC = () => {
  const { cakes: allCakes, catalogSection, setCatalogSection, searchQuery, setSearchQuery, selectedCategory, setSelectedCategory } = useApp();
  const [dietaryFilter, setDietaryFilter] = useState<'all' | 'eggless' | 'egg'>('all');

  // The admin screen loads hidden items into the same list
  const cakes = allCakes.filter(c => c.isAvailable !== false);
  const sectionItems = cakes.filter(c => (c.itemType === 'biscuit') === (catalogSection === 'biscuits'));
  const categories = [...new Map(sectionItems.filter(c => c.category).map(c => [c.category!, c])).entries()];

  // A search looks through the whole menu, cakes and biscuits together
  const q = searchQuery.trim().toLowerCase();
  const items = (q ? cakes : sectionItems).filter(c =>
    (q ? [c.name, c.description, c.category].some(t => t?.toLowerCase().includes(q))
       : selectedCategory === 'All' || c.category?.toLowerCase() === selectedCategory.toLowerCase()) &&
    (dietaryFilter === 'all' || (c.dietary || 'eggless') === dietaryFilter)
  );

  const chooseSection = (section: 'cakes' | 'biscuits') => { setCatalogSection(section); setSelectedCategory('All'); };
  const clearFilters = () => { setSearchQuery(''); setSelectedCategory('All'); setDietaryFilter('all'); };

  return (
    <div className="max-w-7xl mx-auto md:px-8 md:py-6">
      <h1 className="sr-only">Menu</h1>

      <div className="px-3 md:px-0 py-3 md:pb-6 flex flex-col md:flex-row md:items-center gap-3">
        {q ? (
          <p role="status" className="flex-1 min-h-11 flex items-center font-bold text-lg">{items.length} result{items.length !== 1 && 's'} for “{searchQuery.trim()}”</p>
        ) : (
          <div role="group" aria-label="Cakes or biscuits" className="grid grid-cols-2 md:w-96 p-1 rounded-xl bg-cream">
            {(['cakes', 'biscuits'] as const).map(s => (
              <button key={s} onClick={() => chooseSection(s)} aria-pressed={catalogSection === s} className={`min-h-11 rounded-lg font-semibold ${catalogSection === s ? 'bg-white text-berry shadow-sm' : 'text-cocoa'}`}>
                {s === 'cakes' ? 'Cakes' : 'Biscuits'}
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-2 md:ml-auto" role="group" aria-label="Veg or non-veg">
          {([['eggless', 'Veg (eggless)'], ['egg', 'Non-veg (egg)']] as const).map(([value, label]) => {
            const active = dietaryFilter === value;
            return (
              <button key={value} onClick={() => setDietaryFilter(active ? 'all' : value)} aria-pressed={active} className={`min-h-11 px-3 rounded-xl border inline-flex items-center gap-1.5 ${active ? 'bg-ink border-ink text-white' : 'bg-white border-ink/25 hover:border-ink'}`}>
                <DietaryBadge dietary={value} className={active ? 'text-white!' : ''}>{label}</DietaryBadge>
                {active && <X className="w-4 h-4" />}
              </button>
            );
          })}
        </div>
      </div>

      {cakes.length === 0 ? (
        <MenuStatus />
      ) : (
        <div className={`border-t border-line md:border-0 ${q ? '' : 'grid grid-cols-[5.25rem_minmax(0,1fr)] md:grid-cols-[13rem_minmax(0,1fr)] md:gap-8'}`}>
          {!q && (
            <div role="group" aria-label="Category" className="bg-blush md:bg-transparent">
              <div className="sticky top-16 md:top-36 lg:top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto no-scrollbar">
                {[['All', sectionItems[0]] as const, ...categories].map(([name, item]) => {
                  const active = selectedCategory.toLowerCase() === name.toLowerCase();
                  return (
                    <button key={name} onClick={() => setSelectedCategory(name)} aria-pressed={active}
                      className={`w-full px-1.5 py-2.5 md:p-2 flex flex-col md:flex-row items-center gap-1.5 md:gap-3 text-center md:text-left text-xs md:text-base leading-tight border-l-4 md:border-l-0 md:rounded-xl ${active ? 'bg-white md:bg-cream border-berry font-bold' : 'border-transparent text-cocoa hover:bg-white md:hover:bg-blush'}`}>
                      <span className="w-12 h-12 rounded-xl overflow-hidden bg-cream shrink-0">{item && <img src={item.images[0]} alt="" className="w-full h-full object-cover" />}</span>
                      <span className="w-full wrap-break-word">{name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="px-3 md:px-0 pt-3 md:pt-0 pb-40 md:pb-6 min-h-[60dvh]">
            {items.length === 0 ? (
              <div className="py-16 text-center space-y-4">
                <p className="text-lg font-bold">{q ? 'No item matches that search' : 'Nothing matches those filters'}</p>
                <button onClick={clearFilters} className="btn-line">{q ? 'See the whole menu' : 'Clear filters'}</button>
              </div>
            ) : (
              <div className={`grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-3 md:gap-x-5 md:gap-y-9 ${q ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
                {items.map(item => <CakeCard key={item.id || item._id} item={item} />)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
