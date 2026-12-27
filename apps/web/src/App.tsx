import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Flame,
  LogOut,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  Mic,
  MicOff,
  Minus,
  Plus,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Trash2,
  User,
  UtensilsCrossed,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  apiRequest,
  ApiError,
  getToken,
  setToken,
  type CartDto,
  type DishDto,
  type OrderDto,
  type OrderPreviewDto,
  type RestaurantDto,
  type UserDto,
} from './api.ts';
import { getCuisineImage, getDishImage } from './images.ts';
import { AuthView } from './components/AuthView.tsx';
import { BrandMark } from './components/BrandMark.tsx';
import { CartPanel, CheckoutModal } from './components/CartPanel.tsx';
import {
  ChatView,
  type ChatMessageItem,
  type ChatRecommendation,
} from './components/ChatView.tsx';
import { FoodCard, RestaurantCard, VegIndicator } from './components/FoodCard.tsx';
import { GenieAssistant } from './components/GenieAssistant.tsx';
import { GenieAvatar } from './components/GenieAvatar.tsx';
import { stopSpeaking } from './components/GenieSpeech.ts';
import { useGenieVoiceConversation } from './hooks/useGenieVoiceConversation.ts';
import { OrdersView } from './components/OrdersView.tsx';
import { ProfileView } from './components/ProfileView.tsx';

type NavView = 'home' | 'chat' | 'discover' | 'orders' | 'profile';
type EnrichedDish = DishDto & { restaurant?: RestaurantDto };

interface ConversationSummary {
  id: string;
  title: string | null;
  updatedAt: string;
}

const CUISINES = [
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;

const PROMPT_CHIPS: Array<{
  label: string;
  query: string;
  filters: {
    vegOnly?: boolean;
    maxPrice?: number;
    maxEta?: number;
    minSpice?: number;
    cuisine?: string;
  };
}> = [
    { label: 'Something spicy under ₹300', query: '', filters: { maxPrice: 300, minSpice: 4 } },
    { label: 'Healthy vegetarian dinner', query: '', filters: { vegOnly: true, cuisine: 'Healthy' } },
    { label: 'Delivered within 25 minutes', query: '', filters: { maxEta: 25 } },
    { label: 'Dinner for two', query: 'biryani', filters: {} },
    { label: 'Kuch chatpata khana hai', query: '', filters: { cuisine: 'Street Food', minSpice: 3 } },
  ];

function getKolkataHour(): number {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }).format(new Date());
    return Number(hourStr) % 24;
  } catch {
    return new Date().getHours();
  }
}

function getGreeting(name: string): string {
  const hour = getKolkataHour();
  const first = name.trim().split(/\s+/)[0] || 'there';
  if (hour < 12) return `Good morning, ${first}!`;
  if (hour < 17) return `Good afternoon, ${first}!`;
  if (hour < 21) return `Good evening, ${first}!`;
  return `Good night, ${first}!`;
}

function getGenieBubbleText(user: UserDto): string {
  const hour = getKolkataHour();
  if (hour < 12) return `Want a quick ${user.diet} breakfast under ₹${user.defaultBudget}?`;
  if (hour < 17) return `Ready for a tasty lunch within ₹${user.defaultBudget}?`;
  if (hour < 21) return 'Looking for something spicy or a light snack?';
  return 'Craving a comforting dinner from open kitchens?';
}

function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse overflow-hidden rounded-[18px] border border-[#EAEAEA] bg-white"
        >
          <div className="aspect-[4/3] bg-[#F0F0EC]" />
          <div className="space-y-2 p-4">
            <div className="h-4 w-3/4 rounded bg-[#F0F0EC]" />
            <div className="h-3 w-1/2 rounded bg-[#F0F0EC]" />
            <div className="mt-4 h-7 w-1/3 rounded bg-[#F0F0EC]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<UserDto | null>(null);
  const [view, setView] = useState<NavView>('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Agent status & conversation history
  const [agentConfigured, setAgentConfigured] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [chatSending, setChatSending] = useState(false);
  const chatAbortRef = useRef<AbortController | null>(null);

  // Catalog & discovery
  const [loadingDiscovery, setLoadingDiscovery] = useState(false);
  const [restaurants, setRestaurants] = useState<RestaurantDto[]>([]);
  const [dishes, setDishes] = useState<EnrichedDish[]>([]);
  const [selectedCuisine, setSelectedCuisine] = useState<string | null>(null);
  const [selectedRestaurant, setSelectedRestaurant] = useState<RestaurantDto | null>(null);
  const [menuDishes, setMenuDishes] = useState<EnrichedDish[]>([]);
  const [loadingMenu, setLoadingMenu] = useState(false);
  const [selectedDish, setSelectedDish] = useState<EnrichedDish | null>(null);

  // Composer & fallback discovery search
  const [composerText, setComposerText] = useState('');
  const [activeSearchLabel, setActiveSearchLabel] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<EnrichedDish[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Cart, preview & orders
  const [cart, setCart] = useState<CartDto | null>(null);
  const [cartBusy, setCartBusy] = useState(false);
  const [preview, setPreview] = useState<OrderPreviewDto | null>(null);
  const [orderPlacedBanner, setOrderPlacedBanner] = useState<OrderDto | null>(null);
  const [orders, setOrders] = useState<OrderDto[]>([]);

  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    setToast({ kind, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  }, []);

  const loadCart = useCallback(async () => {
    const res = await apiRequest<{ cart: CartDto }>('/api/cart');
    setCart(res.cart);
  }, []);

  const loadOrders = useCallback(async () => {
    const res = await apiRequest<{ items: OrderDto[] }>('/api/orders');
    setOrders(res.items);
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiRequest<{ items: ConversationSummary[] }>('/api/conversations');
      setConversations(res.items);
    } catch {
      // ignore if unavailable
    }
  }, []);

  const loadDiscovery = useCallback(async (u: UserDto) => {
    setLoadingDiscovery(true);
    try {
      const rQs = new URLSearchParams({ city: u.city, limit: '40', sortBy: 'rating' });
      const dQs = new URLSearchParams({
        city: u.city,
        openOnly: 'true',
        limit: '80',
        sortBy: 'rating',
      });
      if (u.diet === 'veg') dQs.set('vegOnly', 'true');
      if (u.diet === 'jain') dQs.set('jainFriendly', 'true');
      if (u.allergens.length > 0) dQs.set('excludeAllergens', u.allergens.join(','));

      const [rRes, dRes] = await Promise.all([
        apiRequest<{ items: RestaurantDto[] }>(`/api/restaurants?${rQs}`),
        apiRequest<{ items: EnrichedDish[] }>(`/api/dishes/search?${dQs}`),
      ]);
      setRestaurants(rRes.items);
      const filteredDishes =
        u.diet === 'eggetarian'
          ? dRes.items.filter((d) => d.vegType === 'veg' || d.vegType === 'egg')
          : dRes.items;
      setDishes(filteredDishes);
    } finally {
      setLoadingDiscovery(false);
    }
  }, []);

  useEffect(() => {
    fetch('/api/agent/status')
      .then((r) => r.json())
      .then((d: { configured?: boolean }) => setAgentConfigured(Boolean(d.configured)))
      .catch(() => setAgentConfigured(false));
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }
    apiRequest<{ user: UserDto }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        return Promise.all([
          loadCart(),
          loadOrders(),
          loadConversations(),
          loadDiscovery(res.user),
        ]);
      })
      .catch(() => {
        setToken(null);
        setUser(null);
      })
      .finally(() => setAuthLoading(false));
  }, [loadCart, loadOrders, loadConversations, loadDiscovery]);

  const handleAuthSuccess = async (token: string, u: UserDto) => {
    setToken(token);
    setUser(u);
    setView('home');
    await Promise.all([loadCart(), loadOrders(), loadConversations(), loadDiscovery(u)]);
    showToast('success', `Welcome, ${u.name.split(/\s+/)[0]}!`);
  };

  const handleLogout = () => {
    voiceRef.current?.stopConversation();
    stopSpeaking();
    chatAbortRef.current?.abort();
    setToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setConversations([]);
    setActiveConvId(null);
    setChatMessages([]);
    setPreview(null);
    setSelectedRestaurant(null);
    setSearchResults(null);
    setActiveSearchLabel(null);
    setComposerText('');
  };

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart?.items ?? []) {
      map.set(item.dishId, item.quantity);
    }
    return map;
  }, [cart]);

  const handleAddToCart = async (dishId: string) => {
    setCartBusy(true);
    try {
      const res = await apiRequest<{ cart: CartDto }>('/api/cart/items', {
        method: 'POST',
        body: JSON.stringify({ dishId, quantity: 1 }),
      });
      setCart(res.cart);
      setPreview(null);
      showToast('success', 'Added to cart.');
    } catch (err) {
      if (err instanceof ApiError) showToast('error', err.message);
      else showToast('error', 'Could not add dish to cart.');
    } finally {
      setCartBusy(false);
    }
  };

  const handleUpdateQty = async (dishId: string, quantity: number) => {
    setCartBusy(true);
    try {
      const res = await apiRequest<{ cart: CartDto }>(`/api/cart/items/${dishId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity }),
      });
      setCart(res.cart);
      setPreview(null);
    } catch (err) {
      if (err instanceof ApiError) showToast('error', err.message);
    } finally {
      setCartBusy(false);
    }
  };

  const handleClearCart = async () => {
    setCartBusy(true);
    try {
      const res = await apiRequest<{ cart: CartDto }>('/api/cart', { method: 'DELETE' });
      setCart(res.cart);
      setPreview(null);
      showToast('success', 'Cart cleared.');
    } catch (err) {
      if (err instanceof ApiError) showToast('error', err.message);
    } finally {
      setCartBusy(false);
    }
  };

  const handlePreviewOrder = async () => {
    setCartBusy(true);
    try {
      const res = await apiRequest<{ preview: OrderPreviewDto }>('/api/orders/preview', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setPreview(res.preview);
      setMobileCartOpen(false);
    } catch (err) {
      if (err instanceof ApiError) showToast('error', err.message);
    } finally {
      setCartBusy(false);
    }
  };

  const handlePlaceOrder = async (additionalAck: boolean) => {
    if (!preview) return;
    setCartBusy(true);
    try {
      const res = await apiRequest<{ order: OrderDto }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          confirmationId: preview.confirmationId,
          ...(preview.requiresAdditionalConfirmation
            ? { additionalConfirmationAcknowledged: additionalAck }
            : {}),
        }),
      });
      setPreview(null);
      setOrderPlacedBanner(res.order);
      await Promise.all([loadCart(), loadOrders()]);
      setView('orders');
      showToast('success', 'Order placed!');
    } catch (err) {
      if (err instanceof ApiError) showToast('error', err.message);
    } finally {
      setCartBusy(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      await apiRequest(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by user' }),
      });
      await loadOrders();
      showToast('success', 'Order cancelled.');
    } catch (err) {
      if (err instanceof ApiError) showToast('error', err.message);
    }
  };

  const openRestaurant = async (r: RestaurantDto) => {
    setSelectedRestaurant(r);
    setView('discover');
    setLoadingMenu(true);
    try {
      const res = await apiRequest<{ restaurant: RestaurantDto; items: DishDto[] }>(
        `/api/restaurants/${r.id}/menu`,
      );
      setMenuDishes(res.items.map((d) => ({ ...d, restaurant: res.restaurant })));
    } catch (err) {
      if (err instanceof ApiError) showToast('error', err.message);
    } finally {
      setLoadingMenu(false);
    }
  };

  const openConversation = async (id: string) => {
    setMobileMenuOpen(false);
    try {
      const res = await apiRequest<{
        conversation: ConversationSummary;
        messages: Array<{
          id: string;
          role: 'user' | 'assistant';
          content: string;
          metadata?: {
            trace?: ChatMessageItem['trace'];
            recommendations?: ChatRecommendation[];
            orderPreview?: Record<string, unknown> | null;
            orderPlaced?: Record<string, unknown> | null;
          };
        }>;
      }>(`/api/conversations/${id}`);
      setActiveConvId(id);
      setChatMessages(
        res.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          trace: m.metadata?.trace,
          recommendations: m.metadata?.recommendations,
          orderPreview: m.metadata?.orderPreview,
          orderPlaced: m.metadata?.orderPlaced,
        })),
      );
      setView('chat');
    } catch (err) {
      if (err instanceof ApiError) showToast('error', err.message);
    }
  };

  const deleteConversation = async (id: string) => {
    if (!window.confirm('Delete this conversation?')) return;
    try {
      await apiRequest(`/api/conversations/${id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        setActiveConvId(null);
        setChatMessages([]);
        setView('home');
      }
      showToast('success', 'Conversation deleted.');
    } catch (err) {
      if (err instanceof ApiError) showToast('error', err.message);
    }
  };

  const sendAgentRef = useRef<(overrideText?: string) => Promise<void>>(async () => { });
  const voice = useGenieVoiceConversation({
    onSubmitTranscript: (text) => {
      void sendAgentRef.current(text);
    },
    onError: (msg) => showToast('error', msg),
  });
  const voiceRef = useRef(voice);
  voiceRef.current = voice;

  const sendAgentMessage = async (overrideText?: string) => {
    const text = (overrideText ?? composerText).trim();
    if (!text || chatSending) return;

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now()}`;
    let fullAssistantText = '';
    setComposerText('');
    setView('chat');
    setChatSending(true);
    setChatMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', content: text },
      { id: assistantMsgId, role: 'assistant', content: '', streaming: true, trace: [] },
    ]);

    const controller = new AbortController();
    chatAbortRef.current = controller;

    try {
      const token = getToken();
      const res = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          ...(activeConvId ? { conversationId: activeConvId } : {}),
          message: text,
          clientMessageId: `cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                ...m,
                streaming: false,
                error:
                  errBody.error?.message ??
                  `AI assistant request failed (${res.status}).`,
              }
              : m,
          ),
        );
        return;
      }

      if (!res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.trim()) continue;
          const evt = JSON.parse(line) as Record<string, unknown>;
          const type = String(evt.type ?? '');

          if (type === 'message_start' && typeof evt.conversationId === 'string') {
            setActiveConvId(evt.conversationId);
          } else if (type === 'text_delta' && typeof evt.delta === 'string') {
            fullAssistantText += evt.delta;
            setChatMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: m.content + evt.delta } : m,
              ),
            );
          } else if (type === 'tool_start') {
            setChatMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                    ...m,
                    trace: [
                      ...(m.trace ?? []),
                      {
                        tool: String(evt.tool),
                        label: String(evt.label),
                        status: 'running',
                      },
                    ],
                  }
                  : m,
              ),
            );
          } else if (type === 'tool_result') {
            setChatMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantMsgId) return m;
                const nextTrace = (m.trace ?? []).slice();
                const idx = nextTrace.findIndex(
                  (t) => t.tool === String(evt.tool) && t.status === 'running',
                );
                const updated = {
                  tool: String(evt.tool),
                  label: String(evt.label),
                  status: (evt.status === 'failed' ? 'failed' : 'completed') as
                    | 'failed'
                    | 'completed',
                  durationMs: typeof evt.durationMs === 'number' ? evt.durationMs : undefined,
                };
                if (idx >= 0) nextTrace[idx] = updated;
                else nextTrace.push(updated);
                return { ...m, trace: nextTrace };
              }),
            );
          } else if (type === 'recommendations' && Array.isArray(evt.items)) {
            setChatMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, recommendations: evt.items as ChatRecommendation[] }
                  : m,
              ),
            );
          } else if (type === 'cart_updated') {
            void loadCart();
          } else if (type === 'order_preview') {
            setChatMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, orderPreview: evt.preview as Record<string, unknown> }
                  : m,
              ),
            );
          } else if (type === 'confirmation_required') {
            setChatMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                    ...m,
                    confirmationRequired: {
                      level: evt.level === 'high_value' ? 'high_value' : 'normal',
                      total: Number(evt.total ?? 0),
                      message: String(evt.message ?? ''),
                    },
                  }
                  : m,
              ),
            );
          } else if (type === 'order_placed') {
            setChatMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, orderPlaced: evt.order as Record<string, unknown> }
                  : m,
              ),
            );
            void Promise.all([loadCart(), loadOrders()]);
          } else if (type === 'error') {
            setChatMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, streaming: false, error: String(evt.message ?? 'Error') }
                  : m,
              ),
            );
          } else if (type === 'done') {
            setChatMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, streaming: false } : m)),
            );
            void loadConversations();
            const spoken =
              typeof evt.spokenText === 'string' && evt.spokenText.trim()
                ? evt.spokenText
                : fullAssistantText;
            const replyLang = evt.language === 'hi-IN' ? 'hi-IN' : evt.language === 'en-IN' ? 'en-IN' : undefined;
            if (voiceRef.current.voiceActive && spoken) {
              voiceRef.current.speakAssistantReply(spoken, replyLang);
            }
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, streaming: false, error: 'Connection interrupted. Please try again.' }
              : m,
          ),
        );
      } else {
        setChatMessages((prev) =>
          prev.map((m) => (m.id === assistantMsgId ? { ...m, streaming: false } : m)),
        );
      }
    } finally {
      setChatSending(false);
      chatAbortRef.current = null;
    }
  };
  sendAgentRef.current = sendAgentMessage;

  const runSmartSearch = async (
    label: string,
    query: string,
    filters: {
      vegOnly?: boolean;
      maxPrice?: number;
      maxEta?: number;
      minSpice?: number;
      cuisine?: string;
    } = {},
  ) => {
    if (!user) return;
    setSearching(true);
    setActiveSearchLabel(label);
    setSelectedRestaurant(null);
    setView('home');
    try {
      const qs = new URLSearchParams({
        city: user.city,
        openOnly: 'true',
        limit: '24',
        sortBy: filters.maxEta ? 'eta' : filters.maxPrice ? 'price' : 'rating',
      });
      if (query.trim()) qs.set('query', query.trim());
      if (filters.cuisine) qs.set('cuisine', filters.cuisine);
      if (filters.maxPrice) qs.set('maxPrice', String(filters.maxPrice));
      if (filters.maxEta) qs.set('maxEta', String(filters.maxEta));
      if (filters.minSpice !== undefined) qs.set('minSpice', String(filters.minSpice));
      if (filters.vegOnly || user.diet === 'veg') qs.set('vegOnly', 'true');
      if (user.diet === 'jain') qs.set('jainFriendly', 'true');
      if (user.allergens.length > 0) qs.set('excludeAllergens', user.allergens.join(','));

      const res = await apiRequest<{ items: EnrichedDish[] }>(`/api/dishes/search?${qs}`);
      const safeItems =
        user.diet === 'eggetarian'
          ? res.items.filter((d) => d.vegType === 'veg' || d.vegType === 'egg')
          : res.items;
      setSearchResults(safeItems);
    } catch (err) {
      if (err instanceof ApiError) showToast('error', err.message);
    } finally {
      setSearching(false);
    }
  };

  const handleComposerSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = composerText.trim();
    if (!raw) return;

    if (agentConfigured) {
      void sendAgentMessage(raw);
      return;
    }

    const lower = raw.toLowerCase();
    const priceMatch = lower.match(/(?:under|below|less than|<|₹)\s*(\d{2,4})/);
    const etaMatch = lower.match(/(?:in|within|under)\s*(\d{1,2})\s*(?:min|mins|minutes)/);
    const matchedCuisine = CUISINES.find((c) => lower.includes(c.toLowerCase()));
    const filters: {
      vegOnly?: boolean;
      maxPrice?: number;
      maxEta?: number;
      minSpice?: number;
      cuisine?: string;
    } = {};
    if (priceMatch) filters.maxPrice = Number(priceMatch[1]);
    if (etaMatch) filters.maxEta = Number(etaMatch[1]);
    if (matchedCuisine) filters.cuisine = matchedCuisine;
    if (/(spicy|chatpata|teekha|hot)/.test(lower)) filters.minSpice = 3;
    if (/(veg|vegetarian)/.test(lower)) filters.vegOnly = true;

    const cleanQuery = matchedCuisine || /(spicy|chatpata|healthy|quick)/.test(lower) ? '' : raw;
    void runSmartSearch(`Results for “${raw}”`, cleanQuery, filters);
  };

  const sections = useMemo(() => {
    const usedIds = new Set<string>();
    const take = (arr: EnrichedDish[], n: number) => {
      const out: EnrichedDish[] = [];
      for (const d of arr) {
        if (usedIds.has(d.id)) continue;
        out.push(d);
        usedIds.add(d.id);
        if (out.length >= n) break;
      }
      return out;
    };
    const recommended = take(dishes, 4);
    const underBudget = take(
      dishes.filter((d) => d.price <= (user ? Math.min(user.defaultBudget, 350) : 350)),
      4,
    );
    const quick = take(
      dishes
        .slice()
        .sort(
          (a, b) =>
            (a.eta?.estimatedDeliveryMinutes ?? 99) - (b.eta?.estimatedDeliveryMinutes ?? 99),
        ),
      4,
    );
    return { recommended, underBudget, quick };
  }, [dishes, user]);

  const filteredRestaurants = useMemo(() => {
    if (!selectedCuisine) return restaurants;
    return restaurants.filter((r) => r.cuisine === selectedCuisine);
  }, [restaurants, selectedCuisine]);

  const hasCartItems = Boolean(cart && cart.items.length > 0);

  if (authLoading) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[#FAFAF8]">
        <div className="flex items-center gap-3 text-sm font-medium text-[#71717A]">
          <BrandMark size={32} />
          Loading Twiggy Genie...
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthView onSuccess={(t, u) => void handleAuthSuccess(t, u)} />;
  }

  const navItems: Array<{ key: NavView; label: string; Icon: typeof Sparkles }> = [
    { key: 'home', label: 'New craving', Icon: MessageSquarePlus },
    { key: 'discover', label: 'Discover', Icon: Compass },
    { key: 'orders', label: 'My orders', Icon: Clock },
    { key: 'profile', label: 'Food preferences', Icon: SlidersHorizontal },
  ];

  const handleNav = (k: NavView) => {
    setView(k);
    setSelectedRestaurant(null);
    setMobileMenuOpen(false);
    if (k === 'home') {
      setActiveConvId(null);
      setChatMessages([]);
      setSearchResults(null);
      setActiveSearchLabel(null);
    }
    if (k === 'orders') void loadOrders();
  };

  return (
    /* Permanent viewport-locked shell: fixed sidebar + fixed right cart + independently scrolling main workspace */
    <div className="app-shell-locked bg-[#FAFAF8] text-[#161616]">
      {/* Fixed Desktop Left Sidebar (position: fixed, immune to main scroll) */}
      <aside
        data-testid="desktop-sidebar"
        className={`desktop-sidebar hidden border-r border-[#EAEAEA] bg-white transition-[width] duration-200 lg:flex ${sidebarCollapsed ? 'w-[76px]' : 'w-[244px]'
          }`}
      >
        <div className="sidebar-header flex items-center justify-between px-4 py-4">
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="flex items-center gap-2.5 overflow-hidden text-left"
          >
            <BrandMark size={34} />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-[15px] font-bold leading-tight text-[#161616]">
                  Twiggy Genie
                </p>
                <p className="truncate text-[11px] text-[#71717A]">Your cravings. Your rules.</p>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-1.5 text-[#71717A] hover:bg-[#FAFAF8] hover:text-[#161616]"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="sidebar-navigation space-y-1 px-3 py-1">
          {navItems.map(({ key, label, Icon }) => {
            const active = view === key || (key === 'home' && view === 'chat' && !activeConvId);
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleNav(key)}
                title={sidebarCollapsed ? label : undefined}
                className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition ${active
                  ? 'bg-[#FFF3EE] text-[#C83D0B]'
                  : 'text-[#52525B] hover:bg-[#FAFAF8] hover:text-[#161616]'
                  }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Independently scrollable conversation history */}
        <div className="sidebar-history mt-3 px-3">
          {!sidebarCollapsed && conversations.length > 0 && (
            <>
              <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wide text-[#A1A1AA]">
                Recent
              </p>
              <div className="space-y-0.5">
                {conversations.map((c) => (
                  <div
                    key={c.id}
                    className={`group flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs transition ${activeConvId === c.id && view === 'chat'
                      ? 'bg-[#FFF3EE] font-semibold text-[#C83D0B]'
                      : 'text-[#52525B] hover:bg-[#FAFAF8]'
                      }`}
                  >
                    <button
                      type="button"
                      onClick={() => void openConversation(c.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      <span className="truncate">{c.title || 'New craving'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteConversation(c.id)}
                      aria-label="Delete conversation"
                      className="hidden rounded p-1 text-[#A1A1AA] hover:text-red-600 group-hover:inline-flex"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Anchored bottom profile + Sign out */}
        <div className="sidebar-footer border-t border-[#EAEAEA] p-3">
          {!sidebarCollapsed && (
            <div
              data-testid="sidebar-profile"
              className="mb-2 flex items-center gap-2.5 rounded-xl bg-[#FAFAF8] px-3 py-2.5"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FFE4D9] text-xs font-bold text-[#C83D0B]">
                {user.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#161616]">{user.name}</p>
                <p className="truncate text-[11px] text-[#71717A]">
                  {user.city} • <span className="capitalize">{user.diet}</span>
                </p>
              </div>
            </div>
          )}
          <button
            type="button"
            data-testid="sign-out-btn"
            onClick={handleLogout}
            className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl text-xs font-medium text-[#71717A] transition hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="h-4 w-4" />
            {!sidebarCollapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Nav Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="absolute inset-0 bg-black/40"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2 }}
              className="relative flex h-full w-[260px] flex-col bg-white shadow-2xl"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-[#EAEAEA] px-4 py-4">
                <div className="flex items-center gap-2.5">
                  <BrandMark size={32} />
                  <span className="font-bold text-[#161616]">Twiggy Genie</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation"
                  className="rounded-lg p-1.5 text-[#71717A]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="shrink-0 space-y-1 p-3">
                {navItems.map(({ key, label, Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleNav(key)}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium ${view === key ? 'bg-[#FFF3EE] text-[#C83D0B]' : 'text-[#52525B]'
                      }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                ))}
              </nav>
              <div className="mt-auto shrink-0 border-t border-[#EAEAEA] p-3">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 text-sm text-red-600"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Center Column offset by fixed sidebar & fixed right cart */}
      <div
        className={`main-workspace transition-[margin] duration-200 ${sidebarCollapsed ? 'lg:ml-[76px]' : 'lg:ml-[244px]'
          } ${hasCartItems ? 'xl:mr-[348px]' : ''}`}
      >
        {/* Mobile Header */}
        <header className="flex shrink-0 items-center justify-between border-b border-[#EAEAEA] bg-white/95 px-4 py-3 backdrop-blur-sm lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#EAEAEA] text-[#161616]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <BrandMark size={28} />
            <span className="text-sm font-bold text-[#161616]">Twiggy Genie</span>
          </div>
          <button
            type="button"
            onClick={() => setView('profile')}
            aria-label="Profile preferences"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FFF3EE] text-[#C83D0B]"
          >
            <User className="h-4 w-4" />
          </button>
        </header>

        {view === 'chat' ? (
          <ChatView
            messages={chatMessages}
            composerText={composerText}
            setComposerText={setComposerText}
            sending={chatSending}
            onSend={(t) => void sendAgentMessage(t)}
            onStop={() => chatAbortRef.current?.abort()}
            cartQtyMap={cartQtyMap}
            cartBusy={cartBusy}
            onAddDish={(dishId) => void handleAddToCart(dishId)}
            onViewOrders={() => {
              setView('orders');
              void loadOrders();
            }}
            voiceActive={voice.voiceActive}
            voiceState={voice.voiceState}
            voiceLang={voice.voiceLang}
            setVoiceLang={voice.setVoiceLang}
            liveTranscript={voice.liveTranscript}
            audioBlocked={voice.audioBlocked}
            onToggleVoice={voice.toggleVoiceConversation}
          />
        ) : (
          <main
            data-testid="main-scroll-area"
            className="main-scroll-area px-4 py-6 pb-24 sm:px-6 lg:px-10 lg:py-8 lg:pb-10"
          >
            <div className="mx-auto w-full max-w-[1180px]">
              {orderPlacedBanner && view === 'orders' && (
                <div className="mb-5 flex items-center justify-between rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm text-[#15803D]">
                  <span className="font-medium">
                    Order confirmed from {orderPlacedBanner.restaurantName} — live tracking started.
                  </span>
                  <button
                    type="button"
                    onClick={() => setOrderPlacedBanner(null)}
                    aria-label="Dismiss banner"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {view === 'home' && (
                <div className="space-y-10">
                  <section className="mx-auto max-w-3xl text-center">
                    <div className="mb-3 flex flex-col items-center">
                      <div className="mb-2 inline-flex rounded-full border border-[#FFD0BA] bg-white px-3.5 py-1 text-xs font-medium text-[#52525B] shadow-xs">
                        {voice.voiceActive
                          ? voice.voiceState === 'LISTENING'
                            ? 'Listening… speak naturally'
                            : voice.voiceState === 'TRANSCRIBING'
                              ? `“${voice.liveTranscript}”`
                              : voice.voiceState === 'SPEAKING'
                                ? 'Speaking…'
                                : 'Working on your request…'
                          : getGenieBubbleText(user)}
                      </div>
                      <div className="hidden sm:block">
                        <GenieAvatar
                          state={
                            voice.voiceActive && voice.voiceState === 'LISTENING'
                              ? 'listening'
                              : voice.voiceActive && voice.voiceState === 'SPEAKING'
                                ? 'speaking'
                                : 'greeting'
                          }
                          size={136}
                        />
                      </div>
                      <div className="block sm:hidden">
                        <GenieAvatar
                          state={
                            voice.voiceActive && voice.voiceState === 'LISTENING'
                              ? 'listening'
                              : voice.voiceActive && voice.voiceState === 'SPEAKING'
                                ? 'speaking'
                                : 'greeting'
                          }
                          size={96}
                        />
                      </div>
                    </div>
                    <p className="text-sm font-semibold text-[#C83D0B]">{getGreeting(user.name)}</p>
                    <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#161616] sm:text-[40px] sm:leading-[1.12]">
                      What are you craving today?
                    </h1>
                    <p className="mt-2 text-sm text-[#71717A] sm:text-[15px]">
                      Tell Genie your cravings, budget or dietary needs.
                    </p>

                    <form
                      onSubmit={handleComposerSubmit}
                      className="mt-6 rounded-[24px] border border-[#EAEAEA] bg-white p-3 text-left shadow-composer transition focus-within:border-[#FF5C24]"
                    >
                      <textarea
                        rows={2}
                        value={composerText}
                        onChange={(e) => {
                          setComposerText(e.target.value);
                          e.target.style.height = 'auto';
                          e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleComposerSubmit();
                          }
                        }}
                        placeholder="e.g. Something spicy under ₹300, delivered in 25 mins…"
                        className="w-full resize-none bg-transparent px-2 py-1.5 text-[15px] text-[#161616] placeholder:text-[#A1A1AA] focus:outline-none"
                      />

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#F4F4F0] pt-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#F0FDF4] px-2.5 py-1 text-[11px] font-semibold capitalize text-[#15803D]">
                            <ShieldCheck className="h-3 w-3" />
                            {user.diet}
                          </span>
                          {user.allergens.map((a) => (
                            <span
                              key={a}
                              className="rounded-full bg-[#FAFAF8] px-2.5 py-1 text-[11px] font-medium capitalize text-[#52525B]"
                            >
                              No {a.replace('_', ' ')}
                            </span>
                          ))}
                          <span className="rounded-full bg-[#FAFAF8] px-2.5 py-1 text-[11px] font-medium text-[#52525B]">
                            {user.city}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={voice.toggleVoiceConversation}
                            aria-label={voice.voiceActive ? 'Stop voice conversation' : 'Start voice conversation'}
                            title={voice.voiceActive ? 'Stop voice conversation' : 'Start voice conversation'}
                            className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition ${voice.voiceActive
                              ? 'bg-[#FF5C24] text-white'
                              : 'border border-[#EAEAEA] text-[#52525B] hover:bg-[#FFF3EE] hover:text-[#C83D0B]'
                              }`}
                          >
                            {voice.voiceActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                          </button>

                          <button
                            type="submit"
                            disabled={!composerText.trim() || searching}
                            aria-label={agentConfigured ? 'Send message to Genie' : 'Search dishes'}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#C83D0B] px-4 text-xs font-semibold text-white transition hover:bg-[#B03408] disabled:opacity-40"
                          >
                            <Send className="h-3.5 w-3.5" />
                            {agentConfigured ? 'Ask Genie' : 'Send'}
                          </button>
                        </div>
                      </div>
                    </form>

                    {!agentConfigured && (
                      <p className="mt-2.5 text-[11px] text-[#71717A]">
                        AI chat is temporarily unavailable. Smart dietary search is active.
                      </p>
                    )}

                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      {PROMPT_CHIPS.map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => {
                            if (agentConfigured) {
                              void sendAgentMessage(chip.label);
                            } else {
                              void runSmartSearch(chip.label, chip.query, chip.filters);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#EAEAEA] bg-white px-3.5 py-2 text-xs font-medium text-[#161616] shadow-xs transition hover:border-[#FF5C24] hover:bg-[#FFF3EE] hover:text-[#C83D0B]"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[#FF5C24]" />
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </section>

                  {searchResults !== null && (
                    <section className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h2 className="text-lg font-bold text-[#161616]">
                          {activeSearchLabel} ({searchResults.length})
                        </h2>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchResults(null);
                            setActiveSearchLabel(null);
                          }}
                          className="text-xs font-semibold text-[#C83D0B] hover:underline"
                        >
                          Clear results
                        </button>
                      </div>
                      {searching ? (
                        <SkeletonGrid count={4} />
                      ) : searchResults.length === 0 ? (
                        <div className="rounded-[24px] border border-[#EAEAEA] bg-white px-6 py-12 text-center">
                          <Search className="mx-auto mb-3 h-7 w-7 text-[#A1A1AA]" />
                          <p className="text-sm font-semibold text-[#161616]">
                            No eligible dishes match that request
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                          {searchResults.map((d) => (
                            <FoodCard
                              key={d.id}
                              dish={d}
                              quantityInCart={cartQtyMap.get(d.id) ?? 0}
                              disabled={cartBusy}
                              onAdd={() => void handleAddToCart(d.id)}
                              onUpdateQty={(q) => void handleUpdateQty(d.id, q)}
                              onSelect={() => setSelectedDish(d)}
                            />
                          ))}
                        </div>
                      )}
                    </section>
                  )}

                  {loadingDiscovery ? (
                    <SkeletonGrid count={4} />
                  ) : (
                    <>
                      {sections.recommended.length > 0 && (
                        <section className="space-y-4">
                          <div className="flex items-center justify-between">
                            <div>
                              <h2 className="text-xl font-bold tracking-tight text-[#161616]">
                                Recommended for you
                              </h2>
                              <p className="text-xs text-[#71717A]">
                                Curated for your <span className="capitalize">{user.diet}</span>{' '}
                                preferences in {user.city}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleNav('discover')}
                              className="text-xs font-semibold text-[#C83D0B] hover:underline"
                            >
                              See all
                            </button>
                          </div>
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {sections.recommended.map((d) => (
                              <FoodCard
                                key={d.id}
                                dish={d}
                                quantityInCart={cartQtyMap.get(d.id) ?? 0}
                                disabled={cartBusy}
                                onAdd={() => void handleAddToCart(d.id)}
                                onUpdateQty={(q) => void handleUpdateQty(d.id, q)}
                                onSelect={() => setSelectedDish(d)}
                              />
                            ))}
                          </div>
                        </section>
                      )}

                      <section className="space-y-4">
                        <h2 className="text-xl font-bold tracking-tight text-[#161616]">
                          Explore cuisines
                        </h2>
                        <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
                          {CUISINES.map((cuisine) => (
                            <button
                              key={cuisine}
                              type="button"
                              onClick={() => {
                                setSelectedCuisine(cuisine);
                                setView('discover');
                                setSelectedRestaurant(null);
                              }}
                              className="group flex w-[136px] shrink-0 flex-col items-center gap-2 text-center"
                            >
                              <div className="h-[88px] w-[136px] overflow-hidden rounded-2xl border border-[#EAEAEA] bg-white shadow-card">
                                <img
                                  src={getCuisineImage(cuisine)}
                                  alt={cuisine}
                                  loading="lazy"
                                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                />
                              </div>
                              <span className="text-xs font-semibold text-[#161616] group-hover:text-[#C83D0B]">
                                {cuisine}
                              </span>
                            </button>
                          ))}
                        </div>
                      </section>

                      {sections.underBudget.length > 0 && (
                        <section className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h2 className="text-xl font-bold tracking-tight text-[#161616]">
                              Under your budget
                            </h2>
                            <button
                              type="button"
                              onClick={() =>
                                void runSmartSearch('Dishes under ₹350', '', { maxPrice: 350 })
                              }
                              className="text-xs font-semibold text-[#C83D0B] hover:underline"
                            >
                              See all
                            </button>
                          </div>
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {sections.underBudget.map((d) => (
                              <FoodCard
                                key={d.id}
                                dish={d}
                                quantityInCart={cartQtyMap.get(d.id) ?? 0}
                                disabled={cartBusy}
                                onAdd={() => void handleAddToCart(d.id)}
                                onUpdateQty={(q) => void handleUpdateQty(d.id, q)}
                                onSelect={() => setSelectedDish(d)}
                              />
                            ))}
                          </div>
                        </section>
                      )}

                      {sections.quick.length > 0 && (
                        <section className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h2 className="inline-flex items-center gap-1.5 text-xl font-bold tracking-tight text-[#161616]">
                              <Zap className="h-5 w-5 text-[#FF5C24]" />
                              Quick delivery
                            </h2>
                            <button
                              type="button"
                              onClick={() =>
                                void runSmartSearch('Quick delivery under 25 min', '', {
                                  maxEta: 25,
                                })
                              }
                              className="text-xs font-semibold text-[#C83D0B] hover:underline"
                            >
                              See all
                            </button>
                          </div>
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {sections.quick.map((d) => (
                              <FoodCard
                                key={d.id}
                                dish={d}
                                quantityInCart={cartQtyMap.get(d.id) ?? 0}
                                disabled={cartBusy}
                                onAdd={() => void handleAddToCart(d.id)}
                                onUpdateQty={(q) => void handleUpdateQty(d.id, q)}
                                onSelect={() => setSelectedDish(d)}
                              />
                            ))}
                          </div>
                        </section>
                      )}

                      {restaurants.length > 0 && (
                        <section className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h2 className="text-xl font-bold tracking-tight text-[#161616]">
                              Popular in {user.city}
                            </h2>
                            <button
                              type="button"
                              onClick={() => handleNav('discover')}
                              className="text-xs font-semibold text-[#C83D0B] hover:underline"
                            >
                              See all
                            </button>
                          </div>
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {restaurants.slice(0, 6).map((r) => (
                              <RestaurantCard
                                key={r.id}
                                restaurant={r}
                                onOpen={() => void openRestaurant(r)}
                              />
                            ))}
                          </div>
                        </section>
                      )}
                    </>
                  )}
                </div>
              )}

              {view === 'discover' && (
                <div className="space-y-6">
                  {selectedRestaurant ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedRestaurant(null)}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#71717A] hover:text-[#161616]"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Back to restaurants
                      </button>

                      <div className="relative overflow-hidden rounded-[24px] border border-[#EAEAEA] bg-white shadow-card">
                        <div className="relative h-48 sm:h-56">
                          <img
                            src={getCuisineImage(selectedRestaurant.cuisine)}
                            alt={selectedRestaurant.name}
                            className="h-full w-full object-cover"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
                          <div className="absolute bottom-5 left-6 right-6 text-white">
                            <div className="flex flex-wrap items-center gap-2">
                              <h1 className="text-2xl font-extrabold sm:text-3xl">
                                {selectedRestaurant.name}
                              </h1>
                              {!selectedRestaurant.isOpen && (
                                <span className="rounded-full bg-red-600 px-3 py-0.5 text-xs font-semibold">
                                  Closed
                                </span>
                              )}
                            </div>
                            <p className="mt-1 flex flex-wrap items-center gap-3 text-sm text-white/90">
                              <span>{selectedRestaurant.cuisine}</span>
                              <span className="inline-flex items-center gap-1">
                                <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                                {selectedRestaurant.rating.toFixed(1)}
                              </span>
                              <span>{selectedRestaurant.openHours}</span>
                              {selectedRestaurant.eta && (
                                <span>~{selectedRestaurant.eta.estimatedDeliveryMinutes} min</span>
                              )}
                            </p>
                          </div>
                        </div>
                      </div>

                      {loadingMenu ? (
                        <SkeletonGrid count={8} />
                      ) : (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                          {menuDishes.map((d) => (
                            <FoodCard
                              key={d.id}
                              dish={d}
                              cuisine={selectedRestaurant.cuisine}
                              quantityInCart={cartQtyMap.get(d.id) ?? 0}
                              disabled={cartBusy}
                              onAdd={() => void handleAddToCart(d.id)}
                              onUpdateQty={(q) => void handleUpdateQty(d.id, q)}
                              onSelect={() => setSelectedDish(d)}
                            />
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div>
                        <h1 className="text-2xl font-bold tracking-tight text-[#161616]">
                          Discover restaurants in {user.city}
                        </h1>
                        <p className="mt-0.5 text-sm text-[#71717A]">
                          {filteredRestaurants.length} restaurants available
                        </p>
                      </div>

                      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                        <button
                          type="button"
                          onClick={() => setSelectedCuisine(null)}
                          className={`shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition ${selectedCuisine === null
                            ? 'border-[#161616] bg-[#161616] text-white'
                            : 'border-[#EAEAEA] bg-white text-[#161616] hover:border-[#D4D4D8]'
                            }`}
                        >
                          All cuisines
                        </button>
                        {CUISINES.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setSelectedCuisine(c)}
                            className={`shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition ${selectedCuisine === c
                              ? 'border-[#FF5C24] bg-[#FF5C24] text-white'
                              : 'border-[#EAEAEA] bg-white text-[#161616] hover:border-[#D4D4D8]'
                              }`}
                          >
                            {c}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {filteredRestaurants.map((r) => (
                          <RestaurantCard
                            key={r.id}
                            restaurant={r}
                            onOpen={() => void openRestaurant(r)}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {view === 'orders' && (
                <OrdersView
                  orders={orders}
                  onRefresh={() => void loadOrders()}
                  onCancel={(id) => void handleCancelOrder(id)}
                  onBrowse={() => handleNav('discover')}
                />
              )}

              {view === 'profile' && (
                <ProfileView
                  user={user}
                  onSaved={(updated) => {
                    setUser(updated);
                    setPreview(null);
                    void Promise.all([loadCart(), loadDiscovery(updated)]);
                  }}
                />
              )}
            </div>
          </main>
        )}
      </div>

      {/* Floating Ask Genie Assistant on Discover, Orders & Profile */}
      {(view === 'discover' || view === 'orders' || view === 'profile') && (
        <GenieAssistant onOpen={() => handleNav('home')} hasCartOffset={hasCartItems} />
      )}

      {/* Fixed Contextual Right Cart Panel (desktop — only shown when populated) */}
      {hasCartItems && (
        <aside className="desktop-cart-panel hidden border-l border-[#EAEAEA] bg-white xl:flex">
          <CartPanel
            cart={cart}
            user={user}
            busy={cartBusy}
            onUpdateQty={(id, q) => void handleUpdateQty(id, q)}
            onClear={() => void handleClearCart()}
            onPreview={() => void handlePreviewOrder()}
          />
        </aside>
      )}

      {/* Floating Cart Pill (mobile & smaller desktop) */}
      {hasCartItems && (
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="fixed bottom-5 left-1/2 z-30 flex min-h-[50px] -translate-x-1/2 items-center gap-4 rounded-2xl bg-[#161616] px-5 text-sm font-semibold text-white shadow-xl transition hover:bg-black xl:hidden"
        >
          <span className="inline-flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-[#FF5C24]" />
            {cart!.itemCount} {cart!.itemCount === 1 ? 'item' : 'items'}
          </span>
          <span className="text-white/40">|</span>
          <span>₹{cart!.total} • View cart</span>
        </button>
      )}

      {/* Mobile Bottom Sheet Cart */}
      <AnimatePresence>
        {mobileCartOpen && (
          <div className="fixed inset-0 z-50 xl:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileCartOpen(false)}
              className="absolute inset-0 bg-black/45"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.24 }}
              className="absolute bottom-0 left-0 right-0 max-h-[85vh] overflow-hidden rounded-t-[24px] bg-white shadow-2xl"
            >
              <CartPanel
                cart={cart}
                user={user}
                busy={cartBusy}
                onUpdateQty={(id, q) => void handleUpdateQty(id, q)}
                onClear={() => void handleClearCart()}
                onPreview={() => void handlePreviewOrder()}
                onCloseMobile={() => setMobileCartOpen(false)}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Dish Detail Modal */}
      {selectedDish && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-[24px] bg-white shadow-2xl">
            <div className="relative aspect-[16/10] bg-[#F4F4F0]">
              <img
                src={getDishImage({
                  name: selectedDish.name,
                  vegType: selectedDish.vegType,
                  cuisine: selectedDish.restaurant?.cuisine,
                })}
                alt={selectedDish.name}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setSelectedDish(null)}
                aria-label="Close dish details"
                className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-[#161616] shadow-sm"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-xl font-bold text-[#161616]">{selectedDish.name}</h3>
                <VegIndicator vegType={selectedDish.vegType} />
              </div>
              {selectedDish.restaurant && (
                <p className="mt-1 flex items-center gap-1.5 text-sm text-[#71717A]">
                  <Store className="h-3.5 w-3.5" />
                  {selectedDish.restaurant.name}
                </p>
              )}

              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FAFAF8] px-3 py-1 font-medium text-[#161616]">
                  <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                  {selectedDish.rating.toFixed(1)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FAFAF8] px-3 py-1 font-medium text-[#161616]">
                  <Clock className="h-3.5 w-3.5 text-[#FF5C24]" />
                  {selectedDish.eta?.estimatedDeliveryMinutes ?? selectedDish.prepMinutes} min
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FAFAF8] px-3 py-1 font-medium text-[#161616]">
                  <Flame className="h-3.5 w-3.5 text-[#FF5C24]" />
                  Spice {selectedDish.spiceLevel}/5
                </span>
                {selectedDish.jainFriendly && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F0FDF4] px-3 py-1 font-semibold text-[#15803D]">
                    <UtensilsCrossed className="h-3.5 w-3.5" />
                    Jain friendly
                  </span>
                )}
              </div>

              <p className="mt-4 text-xs text-[#71717A]">
                <strong className="text-[#161616]">Declared allergens:</strong>{' '}
                {selectedDish.allergens.length > 0
                  ? selectedDish.allergens.map((a) => a.replace('_', ' ')).join(', ')
                  : 'None listed in the catalogue.'}
              </p>

              <div className="mt-6 flex items-center justify-between gap-4">
                <span className="text-xl font-extrabold text-[#161616]">₹{selectedDish.price}</span>
                {(cartQtyMap.get(selectedDish.id) ?? 0) > 0 ? (
                  <div className="inline-flex items-center rounded-xl border border-[#FF5C24] bg-[#FFF3EE]">
                    <button
                      type="button"
                      disabled={cartBusy}
                      onClick={() =>
                        void handleUpdateQty(
                          selectedDish.id,
                          (cartQtyMap.get(selectedDish.id) ?? 1) - 1,
                        )
                      }
                      className="flex h-11 w-11 items-center justify-center text-[#C83D0B]"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="min-w-[28px] text-center text-sm font-bold text-[#C83D0B]">
                      {cartQtyMap.get(selectedDish.id)}
                    </span>
                    <button
                      type="button"
                      disabled={cartBusy}
                      onClick={() =>
                        void handleUpdateQty(
                          selectedDish.id,
                          (cartQtyMap.get(selectedDish.id) ?? 0) + 1,
                        )
                      }
                      className="flex h-11 w-11 items-center justify-center text-[#C83D0B]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={cartBusy}
                    onClick={() => {
                      void handleAddToCart(selectedDish.id);
                      setSelectedDish(null);
                    }}
                    className="min-h-[44px] flex-1 rounded-xl bg-[#C83D0B] px-5 text-sm font-semibold text-white hover:bg-[#B03408] disabled:opacity-50"
                  >
                    Add to cart
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {preview && (
        <CheckoutModal
          preview={preview}
          user={user}
          busy={cartBusy}
          onConfirm={(ack) => void handlePlaceOrder(ack)}
          onClose={() => setPreview(null)}
        />
      )}

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            role="status"
            className={`fixed right-5 top-5 z-[60] max-w-sm rounded-2xl border px-4 py-3 text-sm font-medium shadow-lg ${toast.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
              }`}
          >
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
