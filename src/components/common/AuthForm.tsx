import React, { useState } from 'react';
import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { auth } from '../../firebase';
import { useApp } from '../../context/AppContext';
import { Loader2 } from 'lucide-react';
import { SUPPORT, normalizePhone } from '../../config';

// Google refuses to open inside the browsers built into other apps ("; wv)" is Android's)
const IN_APP_BROWSER = /Instagram|FBAN|FBAV|FB_IAB|Snapchat|LinkedInApp|; wv\)/i;
const OPEN_ELSEWHERE = `Google sign-in doesn’t open inside other apps such as Instagram. Open ${location.host} in Chrome or Safari, or use your email below.`;
const NO_INTERNET = 'We couldn’t reach Google. Check your connection and try again.';
const GOOGLE_ERRORS: Record<string, string> = {
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again, or use your email below.',
  'auth/popup-closed-by-user': 'The Google window was closed before you finished. Try again, or use your email below.',
  'auth/user-cancelled': 'The Google window was closed before you finished. Try again, or use your email below.',
  'auth/operation-not-supported-in-this-environment': OPEN_ELSEWHERE,
  'auth/web-storage-unsupported': OPEN_ELSEWHERE,
  'auth/network-request-failed': NO_INTERNET
};

// The error sits above the form: bring it into view when the button pressed was further down
const showError = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

/** Google or email sign-in and new accounts, used by the sign-in page and the sign-in sheet */
export const AuthForm: React.FC<{ initialMode: 'login' | 'register'; onDone?: () => void }> = ({ initialMode, onDone }) => {
  const { loginCustomer, loginWithGoogle, registerCustomer } = useApp();
  const [mode, setMode] = useState(initialMode);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [rollNumber, setRollNumber] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const finish = async (attempt: Promise<{ success: boolean; error?: string }>) => {
    setErrorMessage('');
    setIsLoading(true);
    const res = await attempt;
    setIsLoading(false);
    if (res.success) onDone?.();
    else setErrorMessage(res.error || 'That didn’t work. Please try again.');
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage('');
    if (!auth) return setErrorMessage('Google sign-in isn’t available right now. Use your email and password below.');
    if (IN_APP_BROWSER.test(navigator.userAgent)) return setErrorMessage(OPEN_ELSEWHERE);
    if (!navigator.onLine) return setErrorMessage(NO_INTERNET);
    try {
      // The buttons stay on while Google's window is open: the browser takes seconds to report that it was closed
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      // The backend verifies this token with Google; it never trusts a name or email sent by the browser
      await finish(result.user.getIdToken().then(loginWithGoogle));
    } catch (err: any) {
      setIsLoading(false);
      if (err.code === 'auth/cancelled-popup-request') return; // a newer window took over
      // The news that the window was closed comes about 10 seconds late: don't interrupt someone already using the form
      if (err.code === 'auth/popup-closed-by-user' && document.activeElement?.closest('form')) return;
      console.warn('Google sign-in:', err);
      setErrorMessage(GOOGLE_ERRORS[err.code] || 'Google sign-in didn’t work. Try again, or use your email below.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'login') return finish(loginCustomer(email.trim(), password));
    // Only for new passwords: older, shorter ones still sign in
    if (password.trim().length < 8) return setErrorMessage('Use at least 8 characters for your password.');
    const mobile = normalizePhone(phone);
    if (!mobile) return setErrorMessage('Enter a 10-digit Indian mobile number, so we can call you about your order.');
    finish(registerCustomer({ name: name.trim(), email: email.trim(), password, phone: mobile, rollNumber: rollNumber.trim() }));
  };

  const supportLink = 'font-semibold text-ink underline underline-offset-4';

  return (
    <>
      <div role="group" aria-label="New or returning" className="grid grid-cols-2 p-1 rounded-full bg-cream">
        {([['register', 'New account'], ['login', 'Sign in']] as const).map(([m, label]) => (
          <button key={m} type="button" onClick={() => { setMode(m); setErrorMessage(''); }} aria-pressed={mode === m} className={`min-h-11 rounded-full font-semibold ${mode === m ? 'bg-white text-berry shadow-sm' : 'text-cocoa'}`}>{label}</button>
        ))}
      </div>

      <button type="button" onClick={handleGoogleSignIn} disabled={isLoading} className="btn-line w-full">
        <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z" />
          <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 10.02 0 12s.45 3.82 1.25 5.42l4.03-3.15z" />
          <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
        </svg>
        Continue with Google
      </button>

      <div className="flex items-center gap-4 text-muted"><span className="grow border-t border-line" />or use your email<span className="grow border-t border-line" /></div>

      {errorMessage && <p ref={showError} role="alert" className="notice-error">{errorMessage}</p>}

      <form onSubmit={handleSubmit} className="space-y-4">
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
                <input type="tel" autoComplete="tel" placeholder="10 digits" value={phone} onChange={e => setPhone(e.target.value)} required maxLength={20} className="field" />
              </label>
            </div>
          </>
        )}
        <label className="block space-y-1.5"><span className="font-medium">Email</span>
          <input type="email" autoComplete="email" placeholder="you@college.edu" value={email} onChange={e => setEmail(e.target.value)} required maxLength={254} className="field" />
        </label>
        <label className="block space-y-1.5"><span className="font-medium">Password{mode === 'register' && <span className="font-normal text-muted"> (at least 8 characters)</span>}</span>
          <input type={showPassword ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} required maxLength={128} className="field" />
        </label>
        <label className="flex items-center gap-2.5 min-h-11 -mt-2">
          <input type="checkbox" checked={showPassword} onChange={e => setShowPassword(e.target.checked)} className="w-5 h-5 accent-berry" />Show password
        </label>
        <button type="submit" disabled={isLoading} className="btn-primary w-full min-h-14!">
          {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
          {mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
      </form>

      {mode === 'login' && (
        <details>
          <summary className="min-h-11 inline-flex items-center text-muted hover:text-ink underline underline-offset-4 list-none [&::-webkit-details-marker]:hidden">Forgot password?</summary>
          <p className="text-muted">Press Continue with Google and choose the same email: you don’t need the password. No Google account? Call <a className={supportLink} href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`}>{SUPPORT.phone}</a> or email <a className={`${supportLink} wrap-anywhere`} href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a>.</p>
        </details>
      )}
    </>
  );
};
