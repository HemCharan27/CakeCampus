import React from 'react';
import { useApp } from '../../context/AppContext';
import { HeroPhoto } from '../common/HeroPhoto';
import { AuthForm } from '../common/AuthForm';
import { useDeadline } from '../common/useDeadline';
import { BrandLogo } from '../common/BrandLogo';
import { COLLEGE, SUPPORT } from '../../config';

export const SignInScreen: React.FC = () => {
  const { setCurrentScreen } = useApp();
  const { headline } = useDeadline();

  return (
    <div className="min-h-dvh text-ink p-2.5 md:flex md:items-center md:justify-center md:p-8">
      <div className="md:w-full md:max-w-6xl md:grid md:grid-cols-2 md:gap-8">
        <div className="relative rounded-2xl shadow-[0_40px_60px_-24px_rgb(40_26_22/0.6)] bg-bark text-white min-h-72 pt-16 md:min-h-0 md:pt-24 flex flex-col justify-end short:justify-start">
          <HeroPhoto alt="" focus={[.72, .2]} className="rounded-2xl" />
          <div className="absolute inset-0 rounded-2xl bg-linear-to-t from-bark via-bark/40 to-bark/20" />
          <BrandLogo className="absolute! top-4 left-4 md:top-8 md:left-8" />
          <div className="relative px-5 pb-10 md:p-9">
            <h1 className="font-serif text-4xl md:text-6xl short:md:text-5xl leading-[1.02]">{headline}</h1>
            <p className="mt-1.5 text-white/90 hidden md:block">Fresh cakes, ordered by 6 PM and collected on your campus the next day.</p>
          </div>
        </div>

        <main className="glass-bar relative -mt-6 mx-1.5 md:m-0 rounded-2xl px-5 py-6 md:p-10 space-y-5">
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
