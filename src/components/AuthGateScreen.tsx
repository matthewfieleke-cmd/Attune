import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  ArrowRight,
  Link2,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

interface AuthGateScreenProps {
  onEnterDemoSandbox: () => void;
}

export function AuthGateScreen({ onEnterDemoSandbox }: AuthGateScreenProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError(
          'Sign-in window was closed before finishing. Tap Continue with Google whenever you are ready.'
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Your browser blocked the Google sign-in window. Allow popups for this page and try again.'
        );
      } else {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Unable to sign in with Google right now. Please try again.'
        );
      }
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1E242B] flex flex-col">
      <header className="border-b border-[#E6E1D8] bg-[#FAF8F5]/95">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <span className="font-editorial text-2xl font-medium tracking-tight text-[#1E242B]">
            Attune
          </span>
          <span className="text-xs font-medium text-[#55606B]">
            Free · Private · Voice-First Mediation
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-12">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Editorial Value & Architecture Story */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#385347]">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Separate Private Vaults · Real-Time Couple Sync</span>
            </div>

            <h1 className="font-editorial text-4xl sm:text-5xl font-medium text-[#1E242B] leading-[1.12] tracking-tight">
              A calmer way to talk through what matters—together or solo.
            </h1>

            <p className="text-base text-[#55606B] leading-relaxed max-w-xl">
              Each partner signs in with their own Google account on their own
              phone or computer. Your raw vents and 1-on-1 coaching stay strictly
              private, while approved summaries and calm-week rituals sync live
              between you.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="bg-white border border-[#E6E1D8] rounded-2xl p-4 space-y-2">
                <Lock className="w-4 h-4 text-[#334155]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#1E242B] font-sans">
                  1. Private Account
                </h2>
                <p className="text-xs text-[#55606B] leading-relaxed">
                  Database rules lock your vault, raw transcripts, and coach
                  chats exclusively to your Google login.
                </p>
              </div>

              <div className="bg-white border border-[#E6E1D8] rounded-2xl p-4 space-y-2">
                <Link2 className="w-4 h-4 text-[#4A6B5D]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#1E242B] font-sans">
                  2. 6-Character Code
                </h2>
                <p className="text-xs text-[#55606B] leading-relaxed">
                  Start solo right away, then share your 6-character code so
                  your spouse can link from their device in seconds.
                </p>
              </div>

              <div className="bg-white border border-[#E6E1D8] rounded-2xl p-4 space-y-2">
                <Sparkles className="w-4 h-4 text-[#9A5B13]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#1E242B] font-sans">
                  3. Sign-Off Control
                </h2>
                <p className="text-xs text-[#55606B] leading-relaxed">
                  Nothing reaches your shared thread until you read, edit, and
                  explicitly approve every word.
                </p>
              </div>
            </div>
          </div>

          {/* Primary Sign-In Card (above fold on mobile, right column on desktop) */}
          <div className="lg:col-span-5 order-first lg:order-last">
            <div className="bg-white border border-[#E6E1D8] rounded-3xl p-7 sm:p-8 space-y-6 shadow-xs">
              <div className="space-y-2">
                <h2 className="font-editorial text-2xl font-medium text-[#1E242B]">
                  Start with your private account
                </h2>
                <p className="text-sm text-[#55606B] leading-relaxed">
                  Sign in with Google to create your private vault and generate
                  a 6-character invite code for your partner.
                </p>
              </div>

              {authError && (
                <div
                  className="bg-[#FBF1F1] border border-[#E7C8C8] rounded-xl px-4 py-3 text-xs text-[#8C3B3B]"
                  role="alert"
                >
                  {authError}
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleSignIn}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#4A6B5D] hover:bg-[#385347] text-white text-sm font-medium inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
              >
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.92 2.29-1.97 2.99v2.48h3.19c1.86-1.71 2.94-4.24 2.94-7.24 0-.4-.04-.78-.25-1.15z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 21c2.65 0 4.88-.88 6.5-2.38l-3.19-2.48c-.88.59-2 .95-3.31.95-2.55 0-4.71-1.72-5.48-4.03H3.4v2.56C5.01 18.82 8.33 21 12.17 21z"
                  />
                  <path
                    fill="currentColor"
                    d="M6.69 13.06a5.49 5.49 0 0 1 0-3.52V6.98H3.4a9.22 9.22 0 0 0 0 8.64l3.29-2.56z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 5.51c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.04 2.57 14.82 1.6 12.17 1.6 8.33 1.6 5.01 3.78 3.4 6.98l3.29 2.56c.77-2.31 2.93-4.03 5.48-4.03z"
                  />
                </svg>
                <span>
                  {signingIn ? 'Signing in with Google...' : 'Continue with Google'}
                </span>
                {!signingIn && (
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
              </button>

              <p className="text-[11px] text-[#55606B] leading-relaxed">
                100% free with zero paywalls. Each spouse signs in separately
                with their own Google account—no shared passwords required.
              </p>

              <div className="pt-4 border-t border-[#E6E1D8] flex flex-col gap-2">
                <span className="text-xs text-[#55606B]">
                  Just want to explore how a couple conversation works first?
                </span>
                <button
                  type="button"
                  onClick={onEnterDemoSandbox}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] hover:bg-[#F3EFE8] text-xs font-medium text-[#334155] transition-colors"
                >
                  Preview Offline Demo Sandbox (Maya & Jordan)
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
