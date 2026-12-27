import { useState } from 'react';
import { Eye, EyeOff, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { apiRequest, ApiError, type UserDto } from '../api.ts';
import { IMAGE_ASSETS } from '../images.ts';
import { BrandMark } from './BrandMark.tsx';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
const DIETS: Array<{ value: UserDto['diet']; label: string; desc: string }> = [
  { value: 'veg', label: 'Vegetarian', desc: 'Plant-based & dairy' },
  { value: 'jain', label: 'Jain', desc: 'Strictly Jain-friendly' },
  { value: 'eggetarian', label: 'Eggetarian', desc: 'Veg & egg dishes' },
  { value: 'nonveg', label: 'Non-Veg', desc: 'All dishes allowed' },
];
const ALLERGENS = ['peanut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish', 'tree_nut'] as const;

interface AuthViewProps {
  onSuccess: (token: string, user: UserDto) => void;
}

export function AuthView({ onSuccess }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [step, setStep] = useState<1 | 2>(1);
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState<string>('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<UserDto['diet']>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [defaultBudget, setDefaultBudget] = useState('1000');

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'signup' && step === 1) {
      if (!name.trim()) {
        setError('Please enter your name.');
        return;
      }
      if (!email.trim() || !email.includes('@')) {
        setError('Please enter a valid email address.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      setStep(2);
      return;
    }

    setBusy(true);
    try {
      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const body =
        mode === 'login'
          ? { email: email.trim(), password }
          : {
              name: name.trim(),
              email: email.trim(),
              password,
              city,
              address: address.trim() || undefined,
              diet,
              allergens,
              defaultBudget: Number(defaultBudget) > 0 ? Number(defaultBudget) : 1000,
            };
      const res = await apiRequest<{ token: string; user: UserDto }>(path, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onSuccess(res.token, res.user);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Could not complete authentication. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-[#FAFAF8] lg:grid-cols-2">
      {/* Left editorial panel (desktop) */}
      <div className="relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between">
        <img
          src={IMAGE_ASSETS.hero}
          alt="Curated spread of modern Indian dishes including masala dosa, paneer butter masala, and biryani"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/25" />

        <div className="relative z-10 flex items-center gap-3 p-10 text-white">
          <BrandMark size={38} />
          <div>
            <p className="text-lg font-bold tracking-tight">Twiggy Genie</p>
            <p className="text-xs text-white/80">Your cravings. Your rules.</p>
          </div>
        </div>

        <div className="relative z-10 max-w-lg p-10 text-white">
          <div className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur-sm">
            <ShieldCheck className="h-3.5 w-3.5 text-[#FF8A60]" />
            Dietary & allergen-aware ordering
          </div>
          <h1 className="text-4xl font-extrabold leading-[1.12] tracking-tight">
            Food discovery built around your taste and safety.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-white/85">
            Set your dietary rules, declared allergens, and budget once. Twiggy Genie checks every
            dish against your preferences before it reaches your cart.
          </p>
        </div>
      </div>

      {/* Right auth form panel */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <BrandMark size={34} />
            <div>
              <p className="text-base font-bold leading-tight text-[#161616]">Twiggy Genie</p>
              <p className="text-xs text-[#71717A]">Your cravings. Your rules.</p>
            </div>
          </div>

          <div className="rounded-[24px] border border-[#EAEAEA] bg-white p-7 shadow-card sm:p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-bold tracking-tight text-[#161616]">
                {mode === 'login'
                  ? 'Welcome back'
                  : step === 1
                    ? 'Create your account'
                    : 'Personalize your rules'}
              </h2>
              <p className="mt-1 text-sm text-[#71717A]">
                {mode === 'login'
                  ? 'Sign in to continue ordering with Twiggy Genie.'
                  : step === 1
                    ? 'Start ordering food tailored to your diet and budget.'
                    : 'You can update these preferences anytime.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'login' || step === 1 ? (
                <>
                  {mode === 'signup' && (
                    <div>
                      <label htmlFor="auth-name" className="mb-1.5 block text-xs font-semibold text-[#161616]">
                        Full name
                      </label>
                      <input
                        id="auth-name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Rohit Sharma"
                        className="w-full rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3.5 py-2.5 text-sm text-[#161616] transition focus:border-[#FF5C24] focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="auth-email" className="mb-1.5 block text-xs font-semibold text-[#161616]">
                      Email address
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3.5 py-2.5 text-sm text-[#161616] transition focus:border-[#FF5C24] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-password" className="mb-1.5 block text-xs font-semibold text-[#161616]">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPw ? 'text' : 'password'}
                        required
                        minLength={mode === 'signup' ? 8 : 1}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                        className="w-full rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3.5 py-2.5 pr-10 text-sm text-[#161616] transition focus:border-[#FF5C24] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        aria-label={showPw ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#161616]"
                      >
                        {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="onb-city" className="mb-1.5 block text-xs font-semibold text-[#161616]">
                        City
                      </label>
                      <select
                        id="onb-city"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3 py-2.5 text-sm text-[#161616] focus:border-[#FF5C24] focus:bg-white focus:outline-none"
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="onb-budget" className="mb-1.5 block text-xs font-semibold text-[#161616]">
                        Default budget (₹)
                      </label>
                      <input
                        id="onb-budget"
                        type="number"
                        min={100}
                        step={50}
                        value={defaultBudget}
                        onChange={(e) => setDefaultBudget(e.target.value)}
                        className="w-full rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3 py-2.5 text-sm text-[#161616] focus:border-[#FF5C24] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="onb-addr" className="mb-1.5 block text-xs font-semibold text-[#161616]">
                      Delivery address <span className="font-normal text-[#71717A]">(optional)</span>
                    </label>
                    <input
                      id="onb-addr"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder={`Street, landmark in ${city}`}
                      className="w-full rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3.5 py-2.5 text-sm text-[#161616] focus:border-[#FF5C24] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-semibold text-[#161616]">Dietary preference</p>
                    <div className="grid grid-cols-2 gap-2">
                      {DIETS.map((d) => (
                        <button
                          key={d.value}
                          type="button"
                          onClick={() => setDiet(d.value)}
                          className={`rounded-xl border px-3 py-2.5 text-left transition ${
                            diet === d.value
                              ? 'border-[#FF5C24] bg-[#FFF3EE]'
                              : 'border-[#EAEAEA] bg-white hover:border-[#D4D4D8]'
                          }`}
                        >
                          <p className="text-xs font-semibold text-[#161616]">{d.label}</p>
                          <p className="text-[11px] text-[#71717A]">{d.desc}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-semibold text-[#161616]">
                      Declared allergens <span className="font-normal text-[#71717A]">(select any)</span>
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGENS.map((a) => {
                        const selected = allergens.includes(a);
                        return (
                          <button
                            key={a}
                            type="button"
                            onClick={() => toggleAllergen(a)}
                            className={`rounded-full border px-3 py-1.5 text-xs font-medium capitalize transition ${
                              selected
                                ? 'border-[#FF5C24] bg-[#FF5C24] text-white'
                                : 'border-[#EAEAEA] bg-[#FAFAF8] text-[#161616] hover:border-[#D4D4D8]'
                            }`}
                          >
                            {a.replace('_', ' ')}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                {mode === 'signup' && step === 2 && (
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="min-h-[44px] rounded-xl border border-[#EAEAEA] px-4 text-sm font-medium text-[#161616] hover:bg-[#FAFAF8]"
                  >
                    Back
                  </button>
                )}
                <button
                  disabled={busy}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#C83D0B] px-5 text-sm font-semibold text-white transition hover:bg-[#B03408] disabled:opacity-60"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {mode === 'login'
                    ? 'Sign in'
                    : step === 1
                      ? 'Continue to preferences'
                      : 'Create account'}
                  {!busy && mode === 'signup' && step === 2 && <Sparkles className="h-4 w-4" />}
                </button>
              </div>
            </form>

            <div className="mt-6 border-t border-[#EAEAEA] pt-5 text-center text-sm text-[#71717A]">
              {mode === 'login' ? (
                <>
                  New to Twiggy Genie?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setStep(1);
                      setError(null);
                    }}
                    className="font-semibold text-[#C83D0B] hover:underline"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setStep(1);
                      setError(null);
                    }}
                    className="font-semibold text-[#C83D0B] hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
