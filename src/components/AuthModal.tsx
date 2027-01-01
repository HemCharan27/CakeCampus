import React from 'react';
import { X } from 'lucide-react';
import { AuthForm } from './common/AuthForm';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register' | 'google';
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, initialMode = 'login' }) => {
  if (!isOpen) return null;
  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }} onClose={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }} aria-labelledby="auth-title" className="sheet">
      <div className="p-5 sm:p-7 space-y-5">
        <div className="flex items-center justify-between">
          <h2 id="auth-title" className="font-serif text-2xl">Sign in to CakeCampus</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="icon-btn -mr-2"><X className="w-5 h-5" /></button>
        </div>
        <AuthForm initialMode={initialMode === 'register' ? 'register' : 'login'} onDone={onClose} />
      </div>
    </dialog>
  );
};
