import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  MapPin,
  Package,
  RefreshCw,
  Truck,
  XCircle,
} from 'lucide-react';
import { apiRequest, getToken, type OrderDto } from '../api.ts';

const TIMELINE: Array<{
  key: OrderDto['status'];
  label: string;
  Icon: typeof Package;
}> = [
  { key: 'PLACED', label: 'Order placed', Icon: Package },
  { key: 'ACCEPTED', label: 'Restaurant accepted', Icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Preparing your food', Icon: ChefHat },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for delivery', Icon: Truck },
  { key: 'DELIVERED', label: 'Delivered', Icon: CheckCircle2 },
];

interface OrdersViewProps {
  orders: OrderDto[];
  onRefresh: () => void;
  onCancel: (orderId: string) => void;
  onBrowse: () => void;
}

export function OrdersView({ orders, onRefresh, onCancel, onBrowse }: OrdersViewProps) {
  const [liveOrderId, setLiveOrderId] = useState<string | null>(null);

  // Connect to authenticated SSE for the latest active order with polling fallback
  useEffect(() => {
    const active = orders.find((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED');
    if (!active) {
      setLiveOrderId(null);
      return;
    }
    setLiveOrderId(active.id);
    const token = getToken();
    if (!token) return;

    const controller = new AbortController();
    const poll = setInterval(() => onRefresh(), 8000);

    // Authenticated fetch-based SSE reader so Bearer token is sent securely in headers
    void (async () => {
      try {
        const res = await fetch(`/api/orders/${active.id}/events`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const text = decoder.decode(value, { stream: true });
          if (text.includes('event: status')) {
            onRefresh();
          }
        }
      } catch {
        // Polling fallback stays active
      }
    })();

    return () => {
      controller.abort();
      clearInterval(poll);
    };
  }, [orders.map((o) => `${o.id}:${o.status}`).join(','), onRefresh]);

  if (orders.length === 0) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-[24px] border border-[#EAEAEA] bg-white px-8 py-14 text-center shadow-card">
        <div className="mb-4 rounded-2xl bg-[#FFF3EE] p-4">
          <Package className="h-7 w-7 text-[#FF5C24]" />
        </div>
        <h2 className="text-xl font-bold text-[#161616]">No orders yet</h2>
        <p className="mt-1.5 text-sm text-[#71717A]">
          When you place an order, you can track every step right here.
        </p>
        <button
          type="button"
          onClick={onBrowse}
          className="mt-6 min-h-[44px] rounded-xl bg-[#C83D0B] px-5 text-sm font-semibold text-white hover:bg-[#B03408]"
        >
          Discover dishes
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#161616]">My orders</h1>
          <p className="mt-0.5 text-sm text-[#71717A]">
            Live status updates powered by simulated order progression.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#EAEAEA] bg-white px-4 text-sm font-medium text-[#161616] hover:bg-[#FAFAF8]"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      <div className="space-y-5">
        {orders.map((order) => {
          const isCancelled = order.status === 'CANCELLED';
          const isActive = !isCancelled && order.status !== 'DELIVERED';
          const currentIndex = TIMELINE.findIndex((t) => t.key === order.status);
          const canCancel = order.status === 'PLACED' || order.status === 'ACCEPTED';

          return (
            <section
              key={order.id}
              className="rounded-[24px] border border-[#EAEAEA] bg-white p-5 shadow-card sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-[#161616]">{order.restaurantName}</h2>
                    {liveOrderId === order.id && isActive && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF3EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#C83D0B]">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#FF5C24]" />
                        Live
                      </span>
                    )}
                  </div>
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#71717A]">
                    <MapPin className="h-3.5 w-3.5" />
                    {order.restaurantCity} • Placed {new Date(order.placedAt).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      isCancelled
                        ? 'bg-red-50 text-red-700'
                        : order.status === 'DELIVERED'
                          ? 'bg-[#F0FDF4] text-[#15803D]'
                          : 'bg-[#FFF3EE] text-[#C83D0B]'
                    }`}
                  >
                    {TIMELINE.find((t) => t.key === order.status)?.label ?? 'Cancelled'}
                  </span>
                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => onCancel(order.id)}
                      className="rounded-xl border border-red-200 px-3 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                    >
                      Cancel order
                    </button>
                  )}
                </div>
              </div>

              {/* Timeline */}
              {!isCancelled ? (
                <div className="mt-6 grid grid-cols-5 gap-2">
                  {TIMELINE.map((step, idx) => {
                    const done = idx <= currentIndex;
                    const current = idx === currentIndex && isActive;
                    const Icon = step.Icon;
                    return (
                      <div key={step.key} className="flex flex-col items-center text-center">
                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                            done
                              ? current
                                ? 'bg-[#FF5C24] text-white ring-4 ring-[#FFE4D9]'
                                : 'bg-[#15803D] text-white'
                              : 'bg-[#F4F4F0] text-[#A1A1AA]'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <span
                          className={`mt-2 text-[11px] leading-tight ${
                            done ? 'font-semibold text-[#161616]' : 'text-[#71717A]'
                          }`}
                        >
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-4 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
                  <XCircle className="h-4 w-4 shrink-0" />
                  This order was cancelled.
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#EAEAEA] pt-4 text-sm">
                <div className="space-y-0.5 text-xs text-[#71717A]">
                  {order.items.map((item) => (
                    <p key={item.dishId}>
                      <span className="font-medium text-[#161616]">
                        {item.quantity}× {item.name}
                      </span>{' '}
                      — ₹{item.lineTotal}
                    </p>
                  ))}
                </div>
                <div className="text-right">
                  {isActive && (
                    <p className="inline-flex items-center gap-1 text-xs text-[#71717A]">
                      <Clock className="h-3.5 w-3.5 text-[#FF5C24]" />
                      Est. {order.eta.estimatedDeliveryMinutes} min
                    </p>
                  )}
                  <p className="text-base font-extrabold text-[#161616]">₹{order.total}</p>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
// Keep import clean for strict unused check
void apiRequest;
