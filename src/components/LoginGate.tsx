import React, { useState, useEffect, useRef } from 'react';
import {
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  Moon,
  Sun,
} from 'lucide-react';
import { ColorTheme, THEMES } from '../utils/theme';
import { AdminUserSession } from './AdminLoginModal';
import { loginAdmin } from '../utils/authClient';

interface LoginGateProps {
  onLoginSuccess: (token: string, user: AdminUserSession) => void;
  isNightMode: boolean;
  onToggleNightMode: () => void;
  colorTheme: ColorTheme;
}

export const LoginGate: React.FC<LoginGateProps> = ({
  onLoginSuccess,
  isNightMode,
  onToggleNightMode,
  colorTheme,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const usernameInputRef = useRef<HTMLInputElement>(null);
  const theme = THEMES[colorTheme] || THEMES.blue;

  useEffect(() => {
    usernameInputRef.current?.focus();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError('Please enter both your username and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await loginAdmin(username, password);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setUsername('');
      setPassword('');
      onLoginSuccess(result.token, result.user);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className={`min-h-screen flex flex-col ${
        isNightMode
          ? 'dark bg-slate-950 text-slate-100'
          : 'bg-slate-50 text-slate-900'
      } antialiased font-sans transition-colors duration-200`}
    >
      {/* Top Bar */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-white p-0.5 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src="/assets/aistudio/Picture233_9d6d2fd6.png"
                alt="Government Hospitals Logo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              NurseChart
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleNightMode}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border whitespace-nowrap shrink-0 ${
              isNightMode
                ? 'bg-slate-800 text-amber-300 border-slate-700 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200 hover:text-slate-900'
            }`}
          >
            {isNightMode ? (
              <>
                <Moon className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                <span>Night Shift</span>
              </>
            ) : (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                <span>Day Shift</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Centered Split */}
      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Editorial Overview */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-4">
              <div className="inline-flex items-center justify-center w-24 h-24 rounded-xl bg-white p-2 border border-slate-200 dark:border-slate-700">
                <img
                  src="/assets/aistudio/Picture233_9d6d2fd6.png"
                  alt="Government Hospitals"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="space-y-2.5">
                <p className={`text-xs font-semibold ${theme.textAccent}`}>
                  Government Hospitals · Clinical Nursing Documentation
                </p>
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                  Structured nursing notes built for bedside rounds.
                </h1>
              </div>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                Sign in with your assigned ward account to access clinical note templates, bedside calculators, shift timers, and template management.
              </p>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-4 max-w-xl">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  01. Standardized EHR Formats
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Switch cleanly between Concise EHR, DAR Focus, SOAP, and Narrative formats across routine, procedure, and ICU/CCU care.
                </p>
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  02. Multi-Patient Shift Worklist
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Draft and switch between independent room and bed notes locally with one-click clipboard copy and print formatting.
                </p>
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  03. Ward Template Administration
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Customize unit protocols, create reusable clinical variables, and export ward configuration backups.
                </p>
              </div>
            </div>
          </div>

          {/* Right Sign-In Panel */}
          <div className="lg:col-span-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7">
              <div className="mb-6">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Workstation Sign In
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Authentication is required to open NurseChart.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div
                    role="alert"
                    className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-username"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Username
                  </label>
                  <input
                    ref={usernameInputRef}
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    disabled={isSubmitting}
                    placeholder="Enter username"
                    className={`w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-800 ${theme.focusBorder} transition-colors`}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="Enter password"
                      className={`w-full pl-3.5 pr-10 py-2.5 text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-800 ${theme.focusBorder} transition-colors`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={`w-full py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60 ${theme.primaryBtn}`}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Signing In...</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Sign In</span>
                    </>
                  )}
                </button>
              </form>

              <p className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                Active sessions remain signed in for one 8-hour shift or until you sign out.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Quiet Footer */}
      <footer className="w-full border-t border-slate-200 dark:border-slate-800 py-3 px-6">
        <div className="max-w-5xl mx-auto flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>NurseChart · Clinical Nursing Documentation</span>
          <span>Authorized Personnel Only</span>
        </div>
      </footer>
    </div>
  );
};
