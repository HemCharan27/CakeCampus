import React from 'react';
import { useApp } from '../../context/AppContext';
import { AuthForm } from '../common/AuthForm';
import { useDeadline } from '../common/useDeadline';
import { BrandLogo } from '../common/BrandLogo';
import { COLLEGE, SUPPORT } from '../../config';

export const SignInScreen: React.FC = () => {
  const { setCurrentScreen } = useApp();
  const { headline } = useDeadline();

  return (
    <div className="stage min-h-dvh text-ink p-2.5 md:flex md:items-center md:justify-center md:p-8">
      <div className="md:w-full md:max-w-6xl md:grid md:grid-cols-2 md:gap-8">
        <div className="sway relative rounded-[2rem] shadow-[0_40px_60px_-24px_rgb(58_20_20/0.6)] bg-ink text-white min-h-72 pt-16 md:min-h-0 md:pt-24 flex flex-col justify-end short:justify-start">
          <img src="/hero_cake.jpg" alt="" className="absolute inset-0 w-full h-full object-cover object-[70%_30%] rounded-[2rem]" />
          <div className="absolute inset-0 rounded-[2rem] bg-linear-to-t from-ink via-ink/40 to-ink/30" />
          <BrandLogo className="absolute! top-4 left-4 md:top-8 md:left-8 [transform:translateZ(50px)]" />
          <i aria-hidden className="pearl pearl-berry absolute w-14 md:w-24 right-4 md:-right-6 -top-1 md:top-10 [transform:translateZ(90px)]" />
          <i aria-hidden className="pearl pearl-cream absolute w-8 md:w-14 right-20 md:right-16 top-12 md:top-2 [transform:translateZ(60px)]" />
          <div className="relative px-5 pb-10 md:p-9 [transform:translateZ(40px)]">
            <h1 className="font-serif text-4xl md:text-6xl short:md:text-5xl leading-[1.02]">{headline}</h1>
            <p className="mt-1.5 text-white/90 hidden md:block">Fresh cakes, ordered by 6 PM and collected on your campus the next day.</p>
          </div>
        </div>

        <main className="glass-bar relative -mt-6 mx-1.5 md:m-0 rounded-[2rem] px-5 py-6 md:p-10 space-y-5">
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
