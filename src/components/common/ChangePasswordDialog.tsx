import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';

/** Without onClose it is a page of its own instead of a dialog: the only ways out are a new password or signing out. */
export const ChangePasswordDialog: React.FC<{ onClose?: () => void; onChanged: () => void }> = ({ onClose, onChanged }) => {
  const { changeAdminPassword, adminUser, logoutAdmin } = useApp();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => { dialogRef.current?.showModal(); }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.trim() !== repeat.trim()) return setError('The two new passwords don’t match.');
    if (next.trim() === current.trim()) return setError('Choose a password that is different from the current one.');
    setError('');
    setIsSaving(true);
    const res = await changeAdminPassword(current, next);
    setIsSaving(false);
    if (res.success) onChanged();
    else setError(res.error || 'The password was not changed.');
  };

  const field = (label: string, value: string, set: (v: string) => void, autoComplete: string, minLength?: number) => (
    <label className="block space-y-1.5">
      <span className="label">{label}</span>
      <input type={show ? 'text' : 'password'} value={value} onChange={e => set(e.target.value)} autoComplete={autoComplete} minLength={minLength} maxLength={128} required className="field" />
    </label>
  );

  const fields = (
    <>
      {/* Lets password managers save the new password against the right account */}
      <input type="email" value={adminUser?.email || ''} autoComplete="username" readOnly hidden />
      {field('Current password', current, setCurrent, 'current-password')}
      {field('New password (8 characters or more)', next, setNext, 'new-password', 8)}
      {field('New password again', repeat, setRepeat, 'new-password', 8)}
      <label className="flex items-center gap-2.5 min-h-11">
        <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} className="w-5 h-5 accent-berry" />
        Show passwords
      </label>
      {error && <p role="alert" className="notice-error">{error}</p>}
    </>
  );

  if (!onClose) return (
    <main className="min-h-dvh bg-blush flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="panel w-full max-w-sm p-5 sm:p-7 space-y-4">
        <h1 className="font-serif text-3xl">Choose a new password</h1>
        <p className="text-muted">This account still has its first password, which other people may know. Change it to open the admin page, and keep the new one somewhere safe.</p>
        {fields}
        <button type="submit" disabled={isSaving} className="btn-primary w-full">{isSaving ? 'Saving…' : 'Save and continue'}</button>
        <button type="button" onClick={logoutAdmin} disabled={isSaving} className="w-full min-h-11 font-semibold text-muted hover:text-ink">Sign out</button>
      </form>
    </main>
  );

  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby="change-password-title" className="sheet">
      <form onSubmit={handleSubmit} className="p-5 sm:p-7 space-y-5">
        <h2 id="change-password-title" className="font-serif text-2xl">Change password</h2>
        <p className="text-muted">Keep the new password somewhere safe. It can’t be recovered from this page. Other devices will be signed out.</p>
        {fields}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="btn-line flex-1">Cancel</button>
          <button type="submit" disabled={isSaving} className="btn-primary flex-1">{isSaving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </dialog>
  );
};
