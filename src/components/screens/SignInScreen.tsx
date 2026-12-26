import React, { useState } from 'react';
import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { auth } from '../../firebase';
import { useApp } from '../../context/AppContext';
import { Loader2 } from 'lucide-react';
import { SUPPORT } from '../../config';

export const SignInScreen: React.FC = () => {
  const { loginCustomer, loginWithGoogle, registerCustomer, setCurrentScreen } = useApp();

  const [mode, setMode] = useState<'login' | 'register'>('register');

  // Form fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [rollNumber, setRollNumber] = useState('');

  // UI state
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    if (!auth) {
      setErrorMessage('Google Sign-In requires Firebase configuration. Please sign in with Email & Password below or configure VITE_FIREBASE_API_KEY.');
      return;
    }
    setIsLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);

      // The backend verifies this token with Google; it never trusts a name or email sent by the browser
      const res = await loginWithGoogle(await result.user.getIdToken());

      if (res.success) {
        setSuccessMessage('Google Sign-In successful!');
        setCurrentScreen('college-select');
      } else {
        setErrorMessage(res.error || 'Google authentication failed.');
      }
    } catch (err: any) {
      if (err.code === 'auth/popup-closed-by-user') {
        // User closed popup
      } else if (err.code === 'auth/unauthorized-domain') {
        setErrorMessage('Domain not authorized in Firebase Auth.');
      } else {
        setErrorMessage(err.message || 'Google Sign-In failed.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    const res = await loginCustomer(email.trim(), password);
    setIsLoading(false);

    if (res.success) {
      setSuccessMessage('Logged in successfully!');
      setCurrentScreen('college-select');
    } else {
      setErrorMessage(res.error || 'Failed to log in.');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (password.length < 4) {
      setErrorMessage('Password must be at least 4 characters long.');
      return;
    }

    setIsLoading(true);
    const res = await registerCustomer({
      name: name.trim(),
      email: email.trim(),
      password: password.trim(),
      phone: phone.trim(),
      rollNumber: rollNumber.trim().toUpperCase()
    });
    setIsLoading(false);

    if (res.success) {
      setSuccessMessage('Account created successfully!');
      setCurrentScreen('college-select');
    } else {
      setErrorMessage(res.error || 'Registration failed.');
    }
  };

  const switchMode = (m: 'login' | 'register') => { setMode(m); setErrorMessage(null); };

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr] bg-white text-ink">
      <div className="relative bg-ink text-white min-h-72 lg:min-h-screen flex flex-col justify-end">
        <img src="/hero_cake.jpg" alt="A slice of chocolate strawberry cake being lifted, dripping with ganache" className="absolute inset-0 w-full h-full object-cover object-[62%_40%]" />
        <div className="absolute inset-0 bg-linear-to-t from-ink via-ink/35 to-ink/40" />
        <p className="absolute top-6 left-5 sm:left-10 font-serif text-3xl">CakeCampus</p>
        <div className="relative px-5 sm:px-10 pt-28 pb-8 lg:pb-14 max-w-xl space-y-3">
          <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl leading-[1.04]">Order today, celebrate tomorrow</h1>
          <p className="text-lg text-white/85">Fresh cakes and biscuits, ordered by 6 PM and collected on your campus the next day.</p>
        </div>
      </div>

      <main className="flex items-center justify-center px-5 sm:px-10 py-10">
        <div className="w-full max-w-md space-y-6">
          <div>
            <h2 className="font-serif text-3xl sm:text-4xl">{mode === 'register' ? 'Create your account' : 'Welcome back'}</h2>
            <p className="text-muted mt-2">
              {mode === 'register' ? 'Already have one? ' : 'New here? '}
              <button type="button" onClick={() => switchMode(mode === 'register' ? 'login' : 'register')} className="text-berry font-semibold underline underline-offset-4">
                {mode === 'register' ? 'Sign in' : 'Create an account'}
              </button>
            </p>
          </div>

          <button type="button" onClick={handleGoogleSignIn} disabled={isLoading} className="btn-line w-full">
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 10.02 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
              />
            </svg>
            Continue with Google
          </button>

          <div className="flex items-center gap-4 text-muted"><span className="grow border-t border-line" />or use your email<span className="grow border-t border-line" /></div>

          {errorMessage && <p role="alert" className="p-4 rounded-xl bg-red-50 text-red-900">{errorMessage}</p>}
          {successMessage && <p role="status" className="p-4 rounded-xl bg-emerald-50 text-emerald-900">{successMessage}</p>}

          <form onSubmit={mode === 'login' ? handleEmailLogin : handleRegister} className="space-y-4">
            {mode === 'register' && (
              <>
                <label className="block space-y-1.5"><span className="font-medium">Full name</span>
                  <input type="text" autoComplete="name" value={name} onChange={e => setName(e.target.value.replace(/[<>{}]/g, ''))} required maxLength={100} className="field" />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1.5"><span className="font-medium">Roll number</span>
                    <input type="text" placeholder="21VV1A0589" value={rollNumber} onChange={e => setRollNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9\-/]/g, ''))} required maxLength={30} className="field" />
                  </label>
                  <label className="block space-y-1.5"><span className="font-medium">Phone</span>
                    <input type="tel" autoComplete="tel-national" placeholder="10 digits" value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, ''))} required maxLength={10} className="field" />
                  </label>
                </div>
              </>
            )}
            <label className="block space-y-1.5"><span className="font-medium">Email</span>
              <input type="email" autoComplete="email" placeholder="you@college.edu" value={email} onChange={e => setEmail(e.target.value)} required maxLength={254} className="field" />
            </label>
            <label className="block space-y-1.5"><span className="font-medium">Password</span>
              <input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} required minLength={4} maxLength={128} className="field" />
            </label>
            <button type="submit" disabled={isLoading} className="btn-primary w-full min-h-13!">
              {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>

          <div className="flex flex-wrap justify-between gap-3 text-muted border-t border-line pt-5">
            <a href={`mailto:${SUPPORT.email}`} className="hover:text-ink underline underline-offset-4">Need help?</a>
            <button onClick={() => setCurrentScreen('admin')} className="hover:text-ink underline underline-offset-4">Admin sign in</button>
          </div>
        </div>
      </main>
    </div>
  );
};
