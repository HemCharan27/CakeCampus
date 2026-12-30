import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { CollegeItem } from '../../types';
import { Search, MapPin, Loader2, Check } from 'lucide-react';

export const CollegeSelectScreen: React.FC = () => {
  const { 
    colleges, 
    isLoadingColleges, 
    selectedCollege, 
    selectCollege, 
    customerUser, 
    logoutCustomer,
    setCurrentScreen 
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(selectedCollege?.id || selectedCollege?._id || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const filteredColleges = colleges.filter(college => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      college.name.toLowerCase().includes(q) ||
      college.code.toLowerCase().includes(q) ||
      (college.location && college.location.toLowerCase().includes(q)) ||
      (college.pickupPoint && college.pickupPoint.toLowerCase().includes(q))
    );
  });

  const handleSelectAndProceed = async (college: CollegeItem) => {
    setSelectedId(college.id || college._id || college.name);
    setIsSubmitting(true);
    setErrorMessage(null);

    const res = await selectCollege(college);
    setIsSubmitting(false);

    if (res.success) {
      setCurrentScreen('home');
    } else {
      setErrorMessage(res.error || 'Failed to select college. Please try again.');
    }
  };

  return (
    <div className="min-h-dvh bg-white text-ink">
      <header className="sticky top-0 z-10 bg-berry text-white">
        <div className="max-w-2xl mx-auto px-4 pb-4">
          <div className="h-16 flex items-center justify-between">
            <span className="font-serif text-2xl">CakeCampus</span>
            <button onClick={() => logoutCustomer()} className="min-h-11 px-2 -mr-2 font-semibold underline underline-offset-4 focus-visible:outline-white!">Sign out</button>
          </div>
          <label className="relative block">
            <span className="sr-only">Search campuses</span>
            <Search className="w-5 h-5 text-muted absolute left-4 top-1/2 -translate-y-1/2" />
            <input type="search" placeholder="Search by campus or city" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="field pl-12! border-transparent!" />
          </label>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-5">
        <h1 className="text-2xl font-bold">Choose your campus{customerUser ? `, ${customerUser.name.split(' ')[0]}` : ''}</h1>
        <p className="text-muted mt-1 mb-3">We bring your orders to the pickup point there.</p>

        {errorMessage && <p role="alert" className="notice-error mb-4">{errorMessage}</p>}

        {isLoadingColleges && colleges.length === 0 ? (
          <p role="status" className="py-16 text-center text-muted">Loading campuses…</p>
        ) : filteredColleges.length === 0 ? (
          <p className="py-16 text-center text-muted">No campus matches that search.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {filteredColleges.map((college) => {
              const id = college.id || college._id || college.name;
              const isSelected = selectedId === id || selectedCollege?.name === college.name;
              return (
                <li key={id}>
                  <button onClick={() => handleSelectAndProceed(college)} disabled={isSubmitting} aria-pressed={isSelected} className={`w-full px-3 py-3.5 text-left flex items-center gap-3.5 hover:bg-blush ${isSelected ? 'bg-berry/6' : ''}`}>
                    <MapPin className="w-6 h-6 text-berry shrink-0" />
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold">{college.name}</span>
                      <span className="block text-sm text-muted">{[college.pickupPoint, college.location].filter(Boolean).join(', ')}</span>
                    </span>
                    {isSelected && (isSubmitting ? <Loader2 className="w-5 h-5 animate-spin text-berry" /> : <Check className="w-5 h-5 text-berry" />)}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
};
