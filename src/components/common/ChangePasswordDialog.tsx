import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';

export const ChangePasswordDialog: React.FC<{ onClose: () => void; onChanged: () => void }> = ({ onClose, onChanged }) => {
  const { changeAdminPassword, adminUser } = useApp();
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
    setError('');
    setIsSaving(true);
    const res = await changeAdminPassword(current, next);
    setIsSaving(false);
    if (res.success) onChanged();
    else setError(res.error || 'The password was not changed.');
  };

  const field = (label: string, value: string, set: (v: string) => void, autoComplete: string, minLength?: number) => (
    <label className="block space-y-1.5">
      <span className="font-semibold">{label}</span>
      <input type={show ? 'text' : 'password'} value={value} onChange={e => set(e.target.value)} autoComplete={autoComplete} minLength={minLength} maxLength={128} required className="field" />
    </label>
  );

  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby="change-password-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl p-6 bg-white text-ink backdrop:bg-black/60">
      <form onSubmit={handleSubmit} className="space-y-4">
        <h2 id="change-password-title" className="font-serif text-2xl">Change password</h2>
        <p className="text-muted">Keep the new password somewhere safe. It can’t be recovered from this page. Other devices will be logged out.</p>
        {/* Lets password managers save the new password against the right account */}
        <input type="email" value={adminUser?.email || ''} autoComplete="username" readOnly hidden />
        {field('Current password', current, setCurrent, 'current-password')}
        {field('New password (8 characters or more)', next, setNext, 'new-password', 8)}
        {field('New password again', repeat, setRepeat, 'new-password', 8)}
        <label className="flex items-center gap-2.5 min-h-11">
          <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} className="w-5 h-5 accent-berry" />
          Show passwords
        </label>
        {error && <p role="alert" className="p-3 rounded-xl bg-berry/10 text-berry-deep font-semibold">{error}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="btn-line flex-1">Cancel</button>
          <button type="submit" disabled={isSaving} className="btn-primary flex-1">{isSaving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </dialog>
  );
};
