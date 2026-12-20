import { useEffect, useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowRight, Eye, EyeOff, ShieldCheck, X } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase.ts';
import { ensureUserProfile } from '../lib/firebaseStore.ts';
import type { AuthUser } from '../shared/types.ts';

interface AuthModalProps {
  open: boolean;
  initialTab?: 'user' | 'admin';
  onClose: () => void;
  onUserSignedIn: (user: AuthUser) => void;
  onAdminSignedIn: (email: string) => void;
}

function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is currently disabled in Firebase Console. Open Authentication > Sign-in method, enable Email/Password, and click Save.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Pop-up blocked by browser. Please allow pop-ups and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Firebase sign-in yet. Add this app domain under Firebase Console > Authentication > Settings > Authorized domains.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error ? err.message : 'Sign in failed. Please try again.';
  }
}

export function AuthModal({
  open,
  initialTab = 'user',
  onClose,
  onUserSignedIn,
  onAdminSignedIn,
}: AuthModalProps) {
  const [roleTab, setRoleTab] = useState<'user' | 'admin'>(initialTab);
  const [userMode, setUserMode] = useState<'login' | 'register'>('login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setRoleTab(initialTab);
      setError(null);
      setNotice(null);
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const isAdmin = roleTab === 'admin';

  const switchRoleTab = (next: 'user' | 'admin') => {
    setRoleTab(next);
    setError(null);
    setNotice(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  };

  const completeSignIn = async (credEmail: string, credName: string) => {
    if (isAdmin) {
      onAdminSignedIn(credEmail);
    } else {
      onUserSignedIn({
        name: credName,
        email: credEmail,
      });
    }
    onClose();
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setGoogleLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserProfile(cred.user);
      await completeSignIn(
        cred.user.email || '',
        cred.user.displayName || cred.user.email?.split('@')[0] || 'User'
      );
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }

    if (!isAdmin && userMode === 'register') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (!isAdmin && userMode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        const displayName = name.trim() || trimmedEmail.split('@')[0];
        await updateProfile(cred.user, { displayName });
        await ensureUserProfile(cred.user, displayName);
        await completeSignIn(cred.user.email || trimmedEmail, displayName);
      } else {
        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        const isNamedAdmin = (cred.user.email || trimmedEmail).toLowerCase() === 'taibamalik210@gmail.com';
        await ensureUserProfile(cred.user, isNamedAdmin ? 'Admin' : undefined);
        await completeSignIn(
          cred.user.email || trimmedEmail,
          isNamedAdmin ? 'Admin' : cred.user.displayName || cred.user.email?.split('@')[0] || 'User'
        );
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const heading = isAdmin
    ? 'Admin sign in'
    : userMode === 'register'
      ? 'Create your account'
      : '';

  const subtitle = isAdmin
    ? ''
    : userMode === 'register'
      ? 'Create an account to submit and track your complaints.'
      : 'Sign in to submit and track your complaints.';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={heading ? 'auth-modal-title' : undefined}
      aria-label={!heading ? 'Sign in' : undefined}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#141413]/45 backdrop-blur-[3px] animate-fade-in"
        onClick={onClose}
      />

      {/* Modal Panel */}
      <div className="relative w-full max-w-[430px] bg-white rounded-2xl border border-[#E8E5DF] shadow-[0_28px_70px_-24px_rgba(20,20,19,0.32)] overflow-hidden animate-modal-in">
        <div className="px-7 pt-7 pb-4 flex items-start justify-between gap-4">
          <div>
            {heading && (
              <h2
                id="auth-modal-title"
                className="font-display text-[22px] font-semibold tracking-[-0.025em] text-[#141413] leading-tight"
              >
                {heading}
              </h2>
            )}
            {subtitle && (
              <p
                className={`text-[13.5px] text-[#66635D] leading-relaxed ${
                  heading ? 'mt-1' : 'pt-1'
                }`}
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-2 -mr-2 -mt-1 rounded-full text-[#78746D] hover:text-[#141413] hover:bg-[#F5F3EF] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-7 pb-7 space-y-5">
          {/* Customer / Admin Switcher */}
          <div className="grid grid-cols-2 p-1 bg-[#F4F2EE] border border-[#E8E5DF] rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => switchRoleTab('user')}
              className={`py-2 rounded-lg transition-colors cursor-pointer ${
                !isAdmin
                  ? 'bg-white text-[#141413] shadow-sm'
                  : 'text-[#66635D] hover:text-[#141413]'
              }`}
            >
              Customer
            </button>
            <button
              type="button"
              onClick={() => switchRoleTab('admin')}
              className={`py-2 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                isAdmin
                  ? 'bg-white text-[#141413] shadow-sm'
                  : 'text-[#66635D] hover:text-[#141413]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#D9480F]" />
              Admin
            </button>
          </div>

          {!isAdmin && (
            <>
              {/* Primary Google Sign-In (Customer only) */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleLoading || submitting}
                className="w-full flex items-center justify-center gap-3 px-4 py-2.5 text-sm font-semibold text-[#141413] bg-white hover:bg-[#FAF9F7] border border-[#DDD8CE] rounded-xl transition-colors disabled:opacity-60 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                {googleLoading ? 'Connecting...' : 'Continue with Google'}
              </button>

              <div className="flex items-center gap-3 text-xs text-[#8A857C]">
                <span className="h-px flex-1 bg-[#E8E5DF]" />
                <span>or use email</span>
                <span className="h-px flex-1 bg-[#E8E5DF]" />
              </div>
            </>
          )}

          {!isAdmin && (
            <div className="flex items-center gap-6 border-b border-[#E8E5DF] text-sm">
              <button
                type="button"
                onClick={() => {
                  setUserMode('login');
                  setError(null);
                  setNotice(null);
                }}
                className={`pb-2.5 font-medium transition-colors border-b-2 -mb-px whitespace-nowrap cursor-pointer ${
                  userMode === 'login'
                    ? 'border-[#D9480F] text-[#141413]'
                    : 'border-transparent text-[#78746D] hover:text-[#141413]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMode('register');
                  setError(null);
                  setNotice(null);
                }}
                className={`pb-2.5 font-medium transition-colors border-b-2 -mb-px whitespace-nowrap cursor-pointer ${
                  userMode === 'register'
                    ? 'border-[#D9480F] text-[#141413]'
                    : 'border-transparent text-[#78746D] hover:text-[#141413]'
                }`}
              >
                Create account
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!isAdmin && userMode === 'register' && (
              <div>
                <label
                  htmlFor="auth-modal-name"
                  className="block text-xs font-medium text-[#44403C] mb-1.5"
                >
                  Full name
                </label>
                <input
                  id="auth-modal-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                  required
                  maxLength={120}
                  className="w-full px-3.5 py-2.5 text-sm text-[#141413] placeholder:text-[#A8A29E] bg-[#FAF9F7] border border-[#DDD8CE] rounded-xl transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D9480F]/25 focus:border-[#D9480F]"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-modal-email"
                className="block text-xs font-medium text-[#44403C] mb-1.5"
              >
                {isAdmin ? 'Admin email' : 'Email address'}
              </label>
              <input
                id="auth-modal-email"
                type="email"
                autoComplete={isAdmin ? 'username' : 'email'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={isAdmin ? 'Enter admin email' : 'you@example.com'}
                required
                maxLength={180}
                className="w-full px-3.5 py-2.5 text-sm text-[#141413] placeholder:text-[#A8A29E] bg-[#FAF9F7] border border-[#DDD8CE] rounded-xl transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D9480F]/25 focus:border-[#D9480F]"
              />
            </div>

            <div>
              <label
                htmlFor="auth-modal-password"
                className="block text-xs font-medium text-[#44403C] mb-1.5"
              >
                {!isAdmin && userMode === 'register' ? 'Create password' : 'Password'}
              </label>
              <div className="relative">
                <input
                  id="auth-modal-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={!isAdmin && userMode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  required
                  minLength={6}
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm text-[#141413] placeholder:text-[#A8A29E] bg-[#FAF9F7] border border-[#DDD8CE] rounded-xl transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D9480F]/25 focus:border-[#D9480F]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#78746D] hover:text-[#141413] transition-colors rounded cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {!isAdmin && userMode === 'register' && (
              <div>
                <label
                  htmlFor="auth-modal-confirm"
                  className="block text-xs font-medium text-[#44403C] mb-1.5"
                >
                  Confirm password
                </label>
                <input
                  id="auth-modal-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  required
                  minLength={6}
                  className="w-full px-3.5 py-2.5 text-sm text-[#141413] placeholder:text-[#A8A29E] bg-[#FAF9F7] border border-[#DDD8CE] rounded-xl transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D9480F]/25 focus:border-[#D9480F]"
                />
              </div>
            )}

            {notice && (
              <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                {notice}
              </p>
            )}

            {error && (
              <p
                role="alert"
                className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 leading-relaxed"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white active:scale-[0.99] disabled:opacity-60 rounded-xl transition-all duration-150 whitespace-nowrap cursor-pointer ${
                isAdmin ? 'bg-[#D9480F] hover:bg-[#B83B0A]' : 'bg-[#141413] hover:bg-[#2A2927]'
              }`}
            >
              {submitting
                ? 'Please wait...'
                : isAdmin
                  ? 'Sign in as Admin'
                  : userMode === 'register'
                    ? 'Create account & continue'
                    : 'Sign in with email'}
              {!submitting && <ArrowRight className="w-4 h-4 shrink-0" />}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
