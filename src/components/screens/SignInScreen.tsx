import React from 'react';
import { useApp } from '../../context/AppContext';
import { AuthForm } from '../common/AuthForm';
import { useDeadline } from '../common/useDeadline';
import { COLLEGE, SUPPORT } from '../../config';

export const SignInScreen: React.FC = () => {
  const { setCurrentScreen } = useApp();
  const { headline } = useDeadline();

  return (
    <div className="min-h-dvh bg-ink md:bg-blush text-ink md:flex md:items-center md:justify-center md:p-8">
      <div className="md:w-full md:max-w-5xl md:grid md:grid-cols-2 md:rounded-3xl md:overflow-hidden md:bg-white md:border md:border-line">
        <div className="relative bg-ink text-white min-h-72 pt-16 md:min-h-0 md:pt-24 flex flex-col justify-end short:justify-start">
          <img src="/hero_cake.jpg" alt="" className="absolute inset-0 w-full h-full object-cover object-[70%_30%]" />
          <div className="absolute inset-0 bg-linear-to-t from-ink via-ink/40 to-ink/30" />
          <p className="absolute top-4 left-5 md:top-9 md:left-9 font-serif text-2xl">CakeCampus</p>
          <div className="relative px-5 pb-10 md:p-9">
            <h1 className="font-serif text-4xl md:text-6xl short:md:text-5xl leading-[1.02]">{headline}</h1>
            <p className="mt-1.5 text-white/90 hidden md:block">Fresh cakes, ordered by 6 PM and collected on your campus the next day.</p>
          </div>
        </div>

        <main className="relative -mt-6 md:mt-0 rounded-t-3xl md:rounded-none bg-white px-5 py-6 md:p-10 space-y-5 min-h-[calc(100dvh-16.5rem)] md:min-h-0">
          <p className="text-muted">For students of {COLLEGE.name} ({COLLEGE.code})</p>
          <AuthForm initialMode="register" />

          <div className="flex flex-wrap justify-between gap-3 text-muted border-t border-line pt-3">
            <a href={`mailto:${SUPPORT.email}`} className="min-h-11 inline-flex items-center hover:text-ink underline underline-offset-4">Need help?</a>
            <button onClick={() => setCurrentScreen('policies')} className="min-h-11 inline-flex items-center hover:text-ink underline underline-offset-4">Refunds and policies</button>
            <button onClick={() => setCurrentScreen('admin')} className="min-h-11 inline-flex items-center hover:text-ink underline underline-offset-4">Admin sign in</button>
          </div>
        </main>
      </div>
    </div>
  );
};
