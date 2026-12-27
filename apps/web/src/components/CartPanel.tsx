import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { CartDto, OrderPreviewDto, UserDto } from '../api.ts';
import { getDishImage } from '../images.ts';

interface CartPanelProps {
  cart: CartDto | null;
  user: UserDto;
  busy: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClear: () => void;
  onPreview: () => void;
  onCloseMobile?: () => void;
}

export function CartPanel({
  cart,
  user,
  busy,
  onUpdateQty,
  onClear,
  onPreview,
  onCloseMobile,
}: CartPanelProps) {
  const hasItems = Boolean(cart && cart.items.length > 0);
  const budgetPct = cart
    ? Math.min(100, Math.round((cart.total / Math.max(1, cart.defaultBudget)) * 100))
    : 0;
  const overBudget = Boolean(cart && cart.total > cart.defaultBudget);

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-[#EAEAEA] px-5 py-4">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-[#FF5C24]" />
          <h2 className="text-[15px] font-bold text-[#161616]">Your Cart</h2>
          {hasItems && (
            <span className="rounded-full bg-[#FFF3EE] px-2 py-0.5 text-xs font-semibold text-[#C83D0B]">
              {cart!.itemCount}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {hasItems && (
            <button
              type="button"
              disabled={busy}
              onClick={onClear}
              aria-label="Clear cart"
              className="rounded-lg p-1.5 text-[#71717A] transition hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close cart"
              className="rounded-lg p-1.5 text-[#71717A] hover:bg-[#FAFAF8]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {!hasItems ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="mb-3 rounded-2xl bg-[#FAFAF8] p-4">
            <ShoppingBag className="h-7 w-7 text-[#A1A1AA]" />
          </div>
          <p className="text-sm font-semibold text-[#161616]">Your cart is empty</p>
          <p className="mt-1 text-xs text-[#71717A]">
            Add dishes from any open restaurant to see live safety checks and delivery time.
          </p>
        </div>
      ) : (
        <>
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {cart!.restaurant && (
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-[#161616]">{cart!.restaurant.name}</p>
                  <p className="text-xs text-[#71717A]">{cart!.restaurant.cuisine}</p>
                </div>
                {cart!.eta && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FAFAF8] px-2.5 py-1 text-xs font-medium text-[#161616]">
                    <Clock className="h-3 w-3 text-[#FF5C24]" />
                    {cart!.eta.estimatedDeliveryMinutes} min
                  </span>
                )}
              </div>
            )}

            <div className="divide-y divide-[#EAEAEA]">
              {cart!.items.map((item) => (
                <div key={item.dishId} className="flex items-center gap-3 py-3">
                  <img
                    src={getDishImage({
                      name: item.dish.name,
                      vegType: item.dish.vegType,
                      cuisine: cart!.restaurant?.cuisine,
                    })}
                    alt={item.dish.name}
                    className="h-12 w-12 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#161616]">{item.dish.name}</p>
                    <p className="text-xs text-[#71717A]">₹{item.lineTotal}</p>
                  </div>
                  <div className="inline-flex items-center rounded-lg border border-[#EAEAEA]">
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Remove one ${item.dish.name}`}
                      onClick={() => onUpdateQty(item.dishId, item.quantity - 1)}
                      className="flex h-7 w-7 items-center justify-center text-[#161616] hover:bg-[#FAFAF8] disabled:opacity-50"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[20px] text-center text-xs font-semibold">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Add one ${item.dish.name}`}
                      onClick={() => onUpdateQty(item.dishId, item.quantity + 1)}
                      className="flex h-7 w-7 items-center justify-center text-[#161616] hover:bg-[#FAFAF8] disabled:opacity-50"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Budget progress */}
            <div className="rounded-2xl border border-[#EAEAEA] bg-[#FAFAF8] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#71717A]">Budget usage</span>
                <span className={`font-semibold ${overBudget ? 'text-amber-700' : 'text-[#161616]'}`}>
                  ₹{cart!.total} / ₹{cart!.defaultBudget}
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EAEAEA]">
                <div
                  className={`h-full rounded-full transition-all ${
                    overBudget ? 'bg-amber-500' : 'bg-[#15803D]'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>

            {/* Genie Safety Shield */}
            <div className="rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#15803D]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                Genie Safety Shield
              </div>
              <ul className="mt-2 space-y-1.5 text-xs text-[#166534]">
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span className="capitalize">Matches your {user.diet} diet preference.</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {user.allergens.length > 0
                      ? `No ${user.allergens.map((a) => a.replace('_', ' ')).join(', ')} listed in the catalogue.`
                      : 'No allergens declared in your profile.'}
                  </span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>Restaurant is open for delivery.</span>
                </li>
              </ul>
              {user.allergens.length > 0 && (
                <p className="mt-2 text-[11px] leading-relaxed text-[#166534]/80">
                  Checks use restaurant-declared catalogue metadata and cannot rule out kitchen
                  cross-contamination.
                </p>
              )}
            </div>
          </div>

          <div className="border-t border-[#EAEAEA] p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm text-[#71717A]">Total payable</span>
              <span className="text-lg font-extrabold text-[#161616]">₹{cart!.total}</span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onPreview}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#C83D0B] text-sm font-semibold text-white transition hover:bg-[#B03408] disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Review order
            </button>
          </div>
        </>
      )}
    </div>
  );
}

interface CheckoutModalProps {
  preview: OrderPreviewDto;
  user: UserDto;
  busy: boolean;
  onConfirm: (additionalAck: boolean) => void;
  onClose: () => void;
}

export function CheckoutModal({ preview, user, busy, onConfirm, onClose }: CheckoutModalProps) {
  const needsExtra = preview.requiresAdditionalConfirmation;
  const [ackChecked, setAckChecked] = useState(false);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[24px] bg-white p-6 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between">
          <div>
            <h2 id="checkout-title" className="text-xl font-bold text-[#161616]">
              Confirm your order
            </h2>
            <p className="mt-0.5 text-sm text-[#71717A]">
              From {preview.restaurant.name} • Arrives in ~{preview.eta.estimatedDeliveryMinutes} min
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="rounded-lg p-1.5 text-[#71717A] hover:bg-[#FAFAF8]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div className="rounded-2xl border border-[#EAEAEA] bg-[#FAFAF8] p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#71717A]">
              Delivering to
            </p>
            <p className="mt-1 text-sm font-medium text-[#161616]">
              {user.address || `${user.city}`}
            </p>
            <p className="text-xs text-[#71717A]">{user.city}</p>
          </div>

          <div className="divide-y divide-[#EAEAEA] rounded-2xl border border-[#EAEAEA] px-4">
            {preview.items.map((item) => (
              <div key={item.dishId} className="flex items-center justify-between py-3 text-sm">
                <span className="text-[#161616]">
                  {item.quantity}× {item.dish.name}
                </span>
                <span className="font-semibold text-[#161616]">₹{item.lineTotal}</span>
              </div>
            ))}
            <div className="flex items-center justify-between py-3 text-sm font-bold text-[#161616]">
              <span>Total payable</span>
              <span className="text-base">₹{preview.total}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-[#F0FDF4] px-3.5 py-2.5 text-xs font-medium text-[#15803D]">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Passed diet, allergen, availability, and budget checks.
          </div>

          {needsExtra && (
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <input
                type="checkbox"
                checked={ackChecked}
                onChange={(e) => setAckChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[#C83D0B]"
              />
              <span>
                <span className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  High-value order approval
                </span>
                <span className="mt-0.5 block text-xs text-amber-900">
                  This order exceeds ₹2,000. Please confirm you explicitly approve placing an order
                  for ₹{preview.total}.
                </span>
              </span>
            </label>
          )}
        </div>

        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] rounded-xl border border-[#EAEAEA] px-5 text-sm font-medium text-[#161616] hover:bg-[#FAFAF8]"
          >
            Edit cart
          </button>
          <button
            type="button"
            disabled={busy || (needsExtra && !ackChecked)}
            onClick={() => onConfirm(ackChecked)}
            className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#C83D0B] px-5 text-sm font-semibold text-white transition hover:bg-[#B03408] disabled:opacity-50"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Place order • ₹{preview.total}
          </button>
        </div>
      </div>
    </div>
  );
}
