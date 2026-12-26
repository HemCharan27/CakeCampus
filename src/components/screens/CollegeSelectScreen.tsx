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
    <div className="min-h-screen bg-white text-ink">
      <header className="border-b border-line">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-18 flex items-center justify-between">
          <span className="font-serif text-2xl sm:text-3xl">CakeCampus</span>
          <button onClick={() => logoutCustomer()} className="min-h-11 text-muted hover:text-ink underline underline-offset-4">Sign out</button>
        </div>
      </header>

      <main className="page">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-9">
          <div>
            <h1 className="page-title">Where are you studying{customerUser ? `, ${customerUser.name.split(' ')[0]}` : ''}?</h1>
            <p className="text-lg text-muted mt-3">We’ll bring your orders to the pickup point on your campus.</p>
          </div>
          <label className="relative block lg:w-80 shrink-0">
            <span className="sr-only">Search campuses</span>
            <Search className="w-5 h-5 text-muted absolute left-4 top-1/2 -translate-y-1/2" />
            <input type="search" placeholder="Search by name or city" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="field pl-12! rounded-full!" />
          </label>
        </div>

        {errorMessage && <p role="alert" className="p-4 mb-6 rounded-xl bg-red-50 text-red-900">{errorMessage}</p>}

        {isLoadingColleges && colleges.length === 0 ? (
          <p className="py-20 text-center text-muted">Loading campuses…</p>
        ) : filteredColleges.length === 0 ? (
          <p className="py-20 text-center text-muted text-lg">No campus matches that search.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredColleges.map((college) => {
              const id = college.id || college._id || college.name;
              const isSelected = selectedId === id || selectedCollege?.name === college.name;
              return (
                <button
                  key={id}
                  onClick={() => handleSelectAndProceed(college)}
                  disabled={isSubmitting}
                  className={`text-left rounded-2xl p-6 border transition-colors flex flex-col ${isSelected ? 'border-berry ring-1 ring-berry bg-berry/5' : 'border-ink/20 hover:border-ink hover:bg-blush'}`}
                >
                  <span className="flex justify-between gap-3">
                    <span className="font-serif text-2xl leading-snug">{college.name}</span>
                    {isSelected && (isSubmitting ? <Loader2 className="w-5 h-5 mt-1.5 animate-spin text-berry" /> : <Check className="w-5 h-5 mt-1.5 text-berry" />)}
                  </span>
                  <span className="text-muted mt-1 mb-8">{college.location}</span>
                  <span className="mt-auto flex items-start gap-2"><MapPin className="w-4 h-4 mt-1 text-berry shrink-0" />{college.pickupPoint}</span>
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
