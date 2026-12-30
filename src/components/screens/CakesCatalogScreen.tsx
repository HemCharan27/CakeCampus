import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Search, X } from 'lucide-react';
import { CakeCard } from '../common/CakeCard';
import { DietaryBadge } from '../common/DietaryBadge';
import { MenuStatus } from '../common/MenuStatus';
import { orderDeadline } from '../../config';

export const CakesCatalogScreen: React.FC = () => {
  const { cakes: allCakes, catalogSection, setCatalogSection, searchQuery, setSearchQuery, selectedCategory, setSelectedCategory } = useApp();
  const [dietaryFilter, setDietaryFilter] = useState<'all' | 'eggless' | 'egg'>('all');

  // The admin screen loads hidden items into the same list
  const cakes = allCakes.filter(c => c.isAvailable !== false);
  const sectionItems = cakes.filter(c => (c.itemType === 'biscuit') === (catalogSection === 'biscuits'));
  const categories = ['All', ...new Set(sectionItems.map(c => c.category).filter((c): c is string => !!c))];

  const q = searchQuery.trim().toLowerCase();
  const items = sectionItems.filter(c =>
    (!q || [c.name, c.description, c.category].some(t => t?.toLowerCase().includes(q))) &&
    (selectedCategory === 'All' || c.category?.toLowerCase() === selectedCategory.toLowerCase()) &&
    (dietaryFilter === 'all' || (c.dietary || 'eggless') === dietaryFilter)
  );

  const chip = (active: boolean) => `px-4 min-h-11 rounded-full border whitespace-nowrap font-medium transition-colors ${
    active ? 'bg-ink border-ink text-white' : 'bg-white border-ink/20 hover:border-ink'}`;

  return (
    <div className="page">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
        <div>
          <h1 className="page-title">The menu</h1>
          <p className="text-muted mt-3 text-lg">{orderDeadline().text}.</p>
        </div>
        <label className="relative block lg:w-80">
          <span className="sr-only">Search the menu</span>
          <Search className="w-5 h-5 text-muted absolute left-4 top-1/2 -translate-y-1/2" />
          <input type="search" placeholder="Search cakes and biscuits" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="field pl-12! rounded-full!" />
        </label>
      </div>

      <div className="border-b border-line flex gap-8 mb-6">
        {(['cakes', 'biscuits'] as const).map(s => (
          <button
            key={s}
            onClick={() => { setCatalogSection(s); setSelectedCategory('All'); }}
            aria-pressed={catalogSection === s}
            className={`pb-3 -mb-px border-b-2 font-serif text-xl sm:text-2xl transition-colors ${catalogSection === s ? 'border-berry' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {s === 'cakes' ? 'Cakes' : 'Biscuits and cookies'}
          </button>
        ))}
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-10">
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 sm:mx-0 sm:px-0 sm:flex-wrap" role="group" aria-label="Category">
          {categories.map(c => (
            <button key={c} onClick={() => setSelectedCategory(c)} aria-pressed={selectedCategory.toLowerCase() === c.toLowerCase()} className={chip(selectedCategory.toLowerCase() === c.toLowerCase())}>{c}</button>
          ))}
        </div>
        <div className="flex gap-2" role="group" aria-label="Veg or non-veg">
          {([['eggless', 'Veg (eggless)'], ['egg', 'Non-veg (egg)']] as const).map(([value, label]) => {
            const active = dietaryFilter === value;
            return (
              <button key={value} onClick={() => setDietaryFilter(active ? 'all' : value)} aria-pressed={active} className={`${chip(active)} inline-flex items-center gap-1.5`}>
                <DietaryBadge dietary={value} className={active ? 'text-white!' : ''}>{label}</DietaryBadge>
                {active && <X className="w-4 h-4" />}
              </button>
            );
          })}
        </div>
      </div>

      {cakes.length === 0 ? (
        <MenuStatus />
      ) : items.length === 0 ? (
        <div className="py-20 text-center space-y-5">
          <p className="font-serif text-2xl">Nothing matches those filters</p>
          <button onClick={() => { setSearchQuery(''); setSelectedCategory('All'); setDietaryFilter('all'); }} className="btn-line">Clear filters</button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-12">
          {items.map(item => <CakeCard key={item.id || item._id} item={item} />)}
        </div>
      )}
    </div>
  );
};
