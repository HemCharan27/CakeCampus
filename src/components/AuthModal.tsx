import React, { useState } from 'react';
import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { auth } from '../firebase';
import { useApp } from '../context/AppContext';
import { 
  X, 
  Lock, 
  Mail, 
  User, 
  GraduationCap, 
  Loader2, 
  CheckCircle2,
  AlertCircle,
  Sparkles
} from 'lucide-react';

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
    <div 
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-fade-in"
    >
      <div className="relative w-full max-w-md my-auto max-h-[90vh] bg-white rounded-2xl border border-line shadow-2xl flex flex-col overflow-hidden">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 w-8 h-8 rounded-full bg-blush hover:bg-berry/15 text-muted flex items-center justify-center cursor-pointer transition-colors z-10"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Modal Scrollable Container */}
        <div className="p-6 sm:p-7 overflow-y-auto space-y-4">
          {/* Modal Header */}
          <div className="text-center space-y-1 pt-1">
            <div className="w-12 h-12 rounded-2xl bg-berry/10 text-berry flex items-center justify-center mx-auto border border-line mb-2">
              <Sparkles className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-semibold text-ink font-serif">
              {mode === 'register' ? 'Join CakeCampus' : 'Welcome Back'}
            </h2>
            <p className="text-sm text-muted">
              Sign in for 1-click cake pre-orders &amp; instant tracking
            </p>
          </div>

          {/* Alert Messages */}
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-berry/10 border border-line text-ink text-sm font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-berry shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* --- STANDARD LOGIN OR REGISTER WITH GOOGLE BUTTON --- */}
          <div className="space-y-4">
            {/* Google One-Click Button */}
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isLoading}
              className="w-full py-3 px-4 rounded-2xl border-2 border-line hover:border-zinc-400 bg-white hover:bg-blush text-sm font-bold text-ink flex items-center justify-center gap-2.5 transition-all cursor-pointer group"
            >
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
              <span>Continue with Google</span>
            </button>

            <div className="relative flex py-1 items-center">
              <div className="grow border-t border-line"></div>
              <span className="shrink mx-3 text-sm text-muted font-semibold">
                or with password
              </span>
              <div className="grow border-t border-line"></div>
            </div>

            {/* Mode Switcher Tabs */}
            <div className="bg-blush p-1 rounded-xl flex items-center gap-1 text-sm font-bold border border-line">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMessage(null);
                }}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                  mode === 'login' ? 'bg-white text-berry' : 'text-muted hover:text-ink'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMessage(null);
                }}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                  mode === 'register' ? 'bg-white text-berry' : 'text-muted hover:text-ink'
                }`}
              >
                Register
              </button>
            </div>

            {mode === 'login' ? (
              /* --- EMAIL & PASSWORD LOGIN FORM --- */
              <form onSubmit={handleEmailLogin} className="space-y-3 animate-fade-in">
                <div className="space-y-1">
                  <label className="text-sm font-bold text-muted">Email Address</label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      placeholder="student@college.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      maxLength={254}
                      className="field pl-10!"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-bold text-muted">Password</label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={4}
                      maxLength={128}
                      className="field pl-10!"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="btn-primary w-full min-h-14!"
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                  <span>Sign In with Password</span>
                </button>
              </form>
            ) : (
              /* --- REGISTRATION FORM --- */
              <form onSubmit={handleRegister} className="space-y-2.5 animate-fade-in">
                <div className="space-y-1">
                  <label className="text-sm font-bold text-muted">Full Name</label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Your full name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      maxLength={100}
                      onInput={(e: React.FormEvent<HTMLInputElement>) => { e.currentTarget.value = e.currentTarget.value.replace(/[<>\{}]/g, '') }}
                      className="field pl-10!"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-sm font-bold text-muted">Student Roll No.</label>
                    <input
                      type="text"
                      placeholder="21VV1A0589"
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      required
                      maxLength={30}
                      onInput={(e: React.FormEvent<HTMLInputElement>) => { e.currentTarget.value = e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9\-\/]/g, '') }}
                      className="field uppercase"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-sm font-bold text-muted">Phone</label>
                    <input
                      type="tel"
                      placeholder="9848034567"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                      maxLength={10}
                      onInput={(e: React.FormEvent<HTMLInputElement>) => { e.currentTarget.value = e.currentTarget.value.replace(/\D/g, '') }}
                      className="field"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-bold text-muted">Email Address</label>
                  <input
                    type="email"
                    placeholder="student@college.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    maxLength={254}
                    className="field"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-bold text-muted">Password</label>
                  <input
                    type="password"
                    placeholder="Create a strong password (min 4 chars)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={4}
                    maxLength={128}
                    className="field"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="btn-primary w-full min-h-14!"
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <GraduationCap className="w-4 h-4" />}
                  <span>Create Student Account</span>
                </button>
              </form>
            )}
          </div>


          <p className="text-sm text-muted text-center">
            By continuing, you agree to CakeCampus terms & fixed pickup schedule policy.
          </p>
        </div>
      </div>
    </div>
  );
};
