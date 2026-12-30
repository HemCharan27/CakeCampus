import React, { useState } from 'react';
import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { auth } from '../firebase';
import { useApp } from '../context/AppContext';
import { X, Loader2 } from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register' | 'google';
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, initialMode = 'login' }) => {
  const { loginCustomer, loginWithGoogle, registerCustomer } = useApp();

  const [mode, setMode] = useState<'login' | 'register'>(
    initialMode === 'register' ? 'register' : 'login'
  );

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

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    if (!auth) {
      setErrorMessage('Google sign-in isn’t available right now. Use your email and password below.');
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
        setTimeout(() => onClose(), 600);
      } else {
        setErrorMessage(res.error || 'Google authentication failed.');
      }
    } catch (err: any) {
      // Firebase popup errors
      if (err.code === 'auth/popup-closed-by-user') {
        // User closed popup — not an error
      } else if (err.code === 'auth/unauthorized-domain') {
        setErrorMessage('Domain not authorized. Add localhost to Firebase Auth authorized domains.');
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
      setTimeout(() => {
        onClose();
      }, 600);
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
      setTimeout(() => {
        onClose();
      }, 600);
    } else {
      setErrorMessage(res.error || 'Registration failed.');
    }
  };



  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }} onClose={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }} aria-labelledby="auth-title" className="sheet">
      <div className="p-5 sm:p-7 space-y-5">
        <div className="flex items-center justify-between">
          <h2 id="auth-title" className="font-serif text-2xl">{mode === 'register' ? 'Create your account' : 'Sign in to CakeCampus'}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="icon-btn -mr-2"><X className="w-5 h-5" /></button>
        </div>

        {errorMessage && <p role="alert" className="notice-error">{errorMessage}</p>}
        {successMessage && <p role="status" className="notice-ok">{successMessage}</p>}

        <button type="button" onClick={handleGoogleSignIn} disabled={isLoading} className="btn-line w-full">
              <svg className="w-4 h-4" viewBox="0 0 24 24">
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

        <div role="group" aria-label="New or returning" className="grid grid-cols-2 p-1 rounded-full bg-cream">
          {([['login', 'Sign in'], ['register', 'New account']] as const).map(([m, label]) => (
            <button key={m} type="button" onClick={() => { setMode(m); setErrorMessage(null); }} aria-pressed={(mode === 'register') === (m === 'register')} className={`min-h-11 rounded-full font-semibold ${(mode === 'register') === (m === 'register') ? 'bg-white text-berry shadow-sm' : 'text-cocoa'}`}>{label}</button>
          ))}
        </div>

        <form onSubmit={mode === 'register' ? handleRegister : handleEmailLogin} className="space-y-4">
          {mode === 'register' && (
            <>
              <label className="block"><span className="label">Full name</span>
                <input type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value.replace(/[<>{}]/g, ''))} required maxLength={100} className="field" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label><span className="label">Roll number</span>
                  <input type="text" value={rollNumber} onChange={(e) => setRollNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9\-/]/g, ''))} required maxLength={30} className="field" />
                </label>
                <label><span className="label">Phone</span>
                  <input type="tel" autoComplete="tel-national" placeholder="10 digits" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} required maxLength={10} className="field" />
                </label>
              </div>
            </>
          )}
          <label className="block"><span className="label">Email</span>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} className="field" />
          </label>
          <label className="block"><span className="label">Password</span>
            <input type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={4} maxLength={128} className="field" />
          </label>
          <button type="submit" disabled={isLoading} className="btn-primary w-full">
            {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}{mode === 'register' ? 'Create account' : 'Sign in'}
          </button>
        </form>
      </div>
    </dialog>
  );
};
