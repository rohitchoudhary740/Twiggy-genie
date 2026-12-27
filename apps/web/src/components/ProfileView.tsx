import { useState } from 'react';
import { Check, Loader2, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError, type UserDto } from '../api.ts';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
const DIETS: Array<{ value: UserDto['diet']; label: string; desc: string }> = [
  { value: 'veg', label: 'Vegetarian', desc: 'Veg dishes only' },
  { value: 'jain', label: 'Jain', desc: 'Strictly Jain-friendly' },
  { value: 'eggetarian', label: 'Eggetarian', desc: 'Veg & egg dishes' },
  { value: 'nonveg', label: 'Non-Veg', desc: 'All dishes allowed' },
];
const ALLERGENS = ['peanut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish', 'tree_nut'] as const;

interface ProfileViewProps {
  user: UserDto;
  onSaved: (user: UserDto) => void;
}

export function ProfileView({ user, onSaved }: ProfileViewProps) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<UserDto['diet']>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [defaultBudget, setDefaultBudget] = useState(String(user.defaultBudget));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setSaved(false);
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: UserDto }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          city,
          address: address.trim(),
          diet,
          allergens,
          defaultBudget: Number(defaultBudget) > 0 ? Number(defaultBudget) : 1000,
        }),
      });
      onSaved(res.user);
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Could not save preferences.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#161616]">Food preferences</h1>
        <p className="mt-0.5 text-sm text-[#71717A]">
          Every dish and cart update is validated against these rules.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-[24px] border border-[#EAEAEA] bg-white p-6 shadow-card sm:p-8"
      >
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {saved && (
          <div className="flex items-center gap-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm font-medium text-[#15803D]">
            <Check className="h-4 w-4" />
            Preferences saved and your recommendations have been updated.
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pref-name" className="mb-1.5 block text-xs font-semibold text-[#161616]">
              Name
            </label>
            <input
              id="pref-name"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSaved(false);
              }}
              className="w-full rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3.5 py-2.5 text-sm focus:border-[#FF5C24] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="pref-city" className="mb-1.5 block text-xs font-semibold text-[#161616]">
              Delivery city
            </label>
            <select
              id="pref-city"
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                setSaved(false);
              }}
              className="w-full rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3.5 py-2.5 text-sm focus:border-[#FF5C24] focus:bg-white focus:outline-none"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="pref-addr" className="mb-1.5 block text-xs font-semibold text-[#161616]">
              Delivery address
            </label>
            <input
              id="pref-addr"
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                setSaved(false);
              }}
              className="w-full rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3.5 py-2.5 text-sm focus:border-[#FF5C24] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="pref-budget" className="mb-1.5 block text-xs font-semibold text-[#161616]">
              Default budget (₹)
            </label>
            <input
              id="pref-budget"
              type="number"
              min={100}
              step={50}
              value={defaultBudget}
              onChange={(e) => {
                setDefaultBudget(e.target.value);
                setSaved(false);
              }}
              className="w-full rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3.5 py-2.5 text-sm focus:border-[#FF5C24] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div>
          <p className="mb-2.5 text-xs font-semibold text-[#161616]">Dietary preference</p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {DIETS.map((d) => (
              <button
                key={d.value}
                type="button"
                onClick={() => {
                  setDiet(d.value);
                  setSaved(false);
                }}
                className={`rounded-xl border p-3 text-left transition ${
                  diet === d.value
                    ? 'border-[#FF5C24] bg-[#FFF3EE]'
                    : 'border-[#EAEAEA] bg-white hover:border-[#D4D4D8]'
                }`}
              >
                <p className="text-xs font-semibold text-[#161616]">{d.label}</p>
                <p className="mt-0.5 text-[11px] text-[#71717A]">{d.desc}</p>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#161616]">
            <ShieldCheck className="h-4 w-4 text-[#15803D]" />
            Declared allergen exclusions
          </p>
          <div className="flex flex-wrap gap-2">
            {ALLERGENS.map((a) => {
              const selected = allergens.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium capitalize transition ${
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

        <div className="flex justify-end border-t border-[#EAEAEA] pt-5">
          <button
            disabled={busy}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#C83D0B] px-6 text-sm font-semibold text-white transition hover:bg-[#B03408] disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Save preferences
          </button>
        </div>
      </form>
    </div>
  );
}
