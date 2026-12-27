import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Flame,
  Mic,
  MicOff,
  Plus,
  Send,
  ShieldCheck,
  Square,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getDishImage } from '../images.ts';
import type { VoiceConversationState } from '../hooks/useGenieVoiceConversation.ts';
import { VegIndicator } from './FoodCard.tsx';
import { GenieActivity, type ActivityStep } from './GenieActivity.tsx';
import { GenieAvatar, type GenieState } from './GenieAvatar.tsx';
import {
  isSpeechSynthesisSupported,
  speakText,
  stopSpeaking,
  type SpeechLang,
} from './GenieSpeech.ts';
import { SafeMarkdown } from './SafeMarkdown.tsx';

export type TraceItem = ActivityStep;

export interface ChatRecommendation {
  id: string;
  restaurant_id: string;
  restaurant_name?: string;
  cuisine?: string;
  name: string;
  price: number;
  rating: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly?: boolean;
  spice_level: number;
  eta?: { estimated_delivery_minutes: number };
  why_matches?: string[];
}

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
  trace?: TraceItem[];
  recommendations?: ChatRecommendation[];
  orderPreview?: Record<string, unknown> | null;
  orderPlaced?: Record<string, unknown> | null;
  confirmationRequired?: { level: 'normal' | 'high_value'; total: number; message: string } | null;
  error?: string | null;
}

interface ChatViewProps {
  messages: ChatMessageItem[];
  composerText: string;
  setComposerText: (v: string) => void;
  sending: boolean;
  onSend: (text?: string) => void;
  onStop: () => void;
  cartQtyMap: Map<string, number>;
  cartBusy: boolean;
  onAddDish: (dishId: string) => void;
  onViewOrders: () => void;
  voiceActive: boolean;
  voiceState: VoiceConversationState;
  voiceLang: SpeechLang;
  setVoiceLang: (l: SpeechLang) => void;
  liveTranscript: string;
  audioBlocked: boolean;
  onToggleVoice: () => void;
}

function deriveAvatarState(msg: ChatMessageItem, isSpeaking: boolean): GenieState {
  if (isSpeaking) return 'speaking';
  if (msg.orderPlaced && typeof msg.orderPlaced.order_id === 'string') return 'order_placed';
  if (msg.error || (msg.trace && msg.trace.some((t) => t.status === 'failed'))) return 'error';
  if (msg.confirmationRequired) return 'awaiting_confirmation';
  if (msg.streaming) {
    if (msg.trace?.some((t) => t.status === 'running' && t.tool === 'search_restaurants')) {
      return 'searching';
    }
    return 'thinking';
  }
  if (msg.recommendations && msg.recommendations.length > 0) return 'recommending';
  return 'idle';
}

export function ChatView({
  messages,
  composerText,
  setComposerText,
  sending,
  onSend,
  onStop,
  cartQtyMap,
  cartBusy,
  onAddDish,
  onViewOrders,
  voiceActive,
  voiceState,
  voiceLang,
  setVoiceLang,
  liveTranscript,
  audioBlocked,
  onToggleVoice,
}: ChatViewProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [showJumpDown, setShowJumpDown] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const hasOrderPlaced = messages.some((m) => Boolean(m.orderPlaced?.order_id));
  const latestConfirmMsgId = [...messages]
    .reverse()
    .find((m) => Boolean(m.confirmationRequired))?.id;

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpDown(distFromBottom > 140);
  };

  const scrollToBottom = () => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distFromBottom < 220) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => { });
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const toggleSpeak = (msg: ChatMessageItem) => {
    if (speakingMsgId === msg.id) {
      stopSpeaking();
      setSpeakingMsgId(null);
      return;
    }
    if (!isSpeechSynthesisSupported()) {
      setVoiceError('Read-aloud is not supported in this browser.');
      return;
    }
    setVoiceError(null);
    speakText({
      text: msg.content,
      lang: voiceLang,
      onStart: () => setSpeakingMsgId(msg.id),
      onEnd: () => setSpeakingMsgId(null),
    });
  };

  const isListening = voiceActive && (voiceState === 'LISTENING' || voiceState === 'TRANSCRIBING');

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-10"
      >
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.map((msg, idx) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-[#FFF3EE] px-4 py-3 text-[15px] leading-relaxed text-[#161616]">
                    {msg.content}
                  </div>
                </div>
              );
            }

            const isLatestAssistant = idx === messages.length - 1;
            const avatarState =
              voiceActive && isLatestAssistant && voiceState === 'SPEAKING'
                ? 'speaking'
                : deriveAvatarState(msg, speakingMsgId === msg.id);
            const showConfirmButtons =
              Boolean(msg.confirmationRequired) &&
              msg.id === latestConfirmMsgId &&
              !hasOrderPlaced;

            return (
              <div key={msg.id} className="flex items-start gap-3">
                <div className="mt-0.5 shrink-0">
                  <GenieAvatar state={avatarState} size={40} />
                </div>
                <div className="min-w-0 flex-1 space-y-3">
                  {msg.trace && msg.trace.length > 0 && <GenieActivity steps={msg.trace} />}

                  {msg.content && (
                    <div className="relative">
                      <SafeMarkdown text={msg.content} />
                      {msg.streaming && (
                        <span className="ml-1 inline-block h-4 w-1.5 animate-pulse bg-[#FF5C24] align-middle" />
                      )}
                    </div>
                  )}

                  {msg.error && (
                    <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{msg.error}</span>
                    </div>
                  )}

                  {msg.recommendations && msg.recommendations.length > 0 && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {msg.recommendations.map((rec) => {
                        const qty = cartQtyMap.get(rec.id) ?? 0;
                        return (
                          <div
                            key={rec.id}
                            className="flex flex-col overflow-hidden rounded-2xl border border-[#EAEAEA] bg-white shadow-card"
                          >
                            <div className="flex gap-3 p-3">
                              <img
                                src={getDishImage({
                                  name: rec.name,
                                  vegType: rec.veg_type,
                                  cuisine: rec.cuisine,
                                })}
                                alt={rec.name}
                                loading="lazy"
                                className="h-20 w-20 shrink-0 rounded-xl object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-1.5">
                                  <p className="line-clamp-1 text-sm font-semibold text-[#161616]">
                                    {rec.name}
                                  </p>
                                  <VegIndicator vegType={rec.veg_type} />
                                </div>
                                {rec.restaurant_name && (
                                  <p className="truncate text-xs text-[#71717A]">
                                    {rec.restaurant_name}
                                  </p>
                                )}
                                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#71717A]">
                                  <span className="font-bold text-[#161616]">₹{rec.price}</span>
                                  {rec.eta && (
                                    <span className="inline-flex items-center gap-0.5">
                                      <Clock className="h-3 w-3 text-[#FF5C24]" />
                                      {rec.eta.estimated_delivery_minutes}m
                                    </span>
                                  )}
                                  <span className="inline-flex items-center gap-0.5">
                                    <Star className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B]" />
                                    {rec.rating.toFixed(1)}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5">
                                    <Flame className="h-3 w-3 text-[#FF5C24]" />
                                    {rec.spice_level}/5
                                  </span>
                                </p>
                              </div>
                            </div>

                            {rec.why_matches && rec.why_matches.length > 0 && (
                              <div className="border-t border-[#F4F4F0] bg-[#FAFAF8] px-3 py-2 text-[11px] text-[#52525B]">
                                {rec.why_matches.join(' ')}
                              </div>
                            )}

                            <div className="flex items-center justify-end border-t border-[#EAEAEA] px-3 py-2">
                              <button
                                type="button"
                                disabled={cartBusy}
                                onClick={() => onAddDish(rec.id)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#FFF3EE] px-3 text-xs font-semibold text-[#C83D0B] transition hover:bg-[#FFE4D9] disabled:opacity-50"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                {qty > 0 ? `Add another (${qty} in cart)` : 'Add to cart'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {msg.confirmationRequired && showConfirmButtons && (
                    <div className="rounded-2xl border border-[#FFD0BA] bg-white p-4 shadow-card">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-[#161616]">
                            {msg.confirmationRequired.level === 'high_value'
                              ? 'One more approval needed (above ₹2,000)'
                              : 'Ready to place your order?'}
                          </p>
                          {msg.orderPreview &&
                            typeof msg.orderPreview.restaurant === 'object' &&
                            msg.orderPreview.restaurant !== null && (
                              <p className="mt-0.5 text-xs text-[#71717A]">
                                {String(
                                  (msg.orderPreview.restaurant as Record<string, unknown>).name ?? '',
                                )}
                                {msg.orderPreview.eta && typeof msg.orderPreview.eta === 'object'
                                  ? ` • ~${String((msg.orderPreview.eta as Record<string, unknown>).estimated_delivery_minutes ?? '')} min`
                                  : ''}
                              </p>
                            )}
                        </div>
                        <span className="text-base font-extrabold text-[#161616]">
                          ₹{msg.confirmationRequired.total}
                        </span>
                      </div>

                      {msg.orderPreview && Array.isArray(msg.orderPreview.items) && (
                        <div className="mt-3 divide-y divide-[#F4F4F0] rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3">
                          {(msg.orderPreview.items as Array<Record<string, unknown>>).map(
                            (it, i) => (
                              <div
                                key={i}
                                className="flex items-center justify-between gap-2 py-2 text-xs"
                              >
                                <span className="truncate font-medium text-[#161616]">
                                  {String(it.quantity ?? 1)}× {String(it.name ?? 'Dish')}
                                </span>
                                <span className="shrink-0 font-semibold text-[#161616]">
                                  ₹{String(it.line_total ?? it.unit_price ?? '')}
                                </span>
                              </div>
                            ),
                          )}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-[#15803D]">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F0FDF4] px-2.5 py-0.5 font-medium">
                          <ShieldCheck className="h-3 w-3" />
                          Safety checks passed
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() =>
                            onSend(
                              msg.confirmationRequired?.level === 'high_value'
                                ? 'I approve the high-value order'
                                : 'yes confirm order',
                            )
                          }
                          className="rounded-xl bg-[#C83D0B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B03408] disabled:opacity-50"
                        >
                          {msg.confirmationRequired.level === 'high_value'
                            ? 'Approve high-value order'
                            : 'Confirm order'}
                        </button>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => onSend('No, wait — do not place it yet')}
                          className="rounded-xl border border-[#EAEAEA] bg-white px-4 py-2 text-xs font-medium text-[#161616] hover:bg-[#FAFAF8]"
                        >
                          Edit cart
                        </button>
                      </div>
                    </div>
                  )}

                  {msg.orderPlaced && typeof msg.orderPlaced.order_id === 'string' && (
                    <div className="rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <GenieAvatar state="order_placed" size={44} />
                          <div>
                            <p className="inline-flex items-center gap-1.5 text-sm font-bold text-[#15803D]">
                              <CheckCircle2 className="h-4 w-4" />
                              Order placed!
                            </p>
                            <p className="text-xs text-[#166534]">
                              {String(msg.orderPlaced.restaurant_name ?? '')} • Order ID:{' '}
                              <code className="font-mono font-semibold">
                                {String(msg.orderPlaced.order_id)}
                              </code>
                            </p>
                          </div>
                        </div>
                        <p className="text-base font-extrabold text-[#15803D]">
                          ₹{String(msg.orderPlaced.total ?? '')}
                        </p>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#BBF7D0] pt-3">
                        <span className="inline-flex items-center gap-1 text-xs text-[#166534]">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Verified backend order
                        </span>
                        <button
                          type="button"
                          onClick={onViewOrders}
                          className="rounded-xl bg-[#15803D] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#166534]"
                        >
                          Track live order
                        </button>
                      </div>
                    </div>
                  )}

                  {!msg.streaming && msg.content && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void copyText(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[#71717A] hover:bg-[#F4F4F0] hover:text-[#161616]"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3 w-3 text-[#15803D]" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSpeak(msg)}
                        aria-label={speakingMsgId === msg.id ? 'Stop reading' : 'Read aloud'}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[#71717A] hover:bg-[#F4F4F0] hover:text-[#161616]"
                      >
                        {speakingMsgId === msg.id ? (
                          <>
                            <VolumeX className="h-3 w-3 text-[#C83D0B]" /> Stop
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3 w-3" /> Listen
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {showJumpDown && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Scroll to latest message"
          className="absolute bottom-28 right-6 flex h-9 w-9 items-center justify-center rounded-full border border-[#EAEAEA] bg-white text-[#161616] shadow-md hover:bg-[#FAFAF8]"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}

      {/* Anchored bottom composer with ONE unified microphone control (no separate Live Mode) */}
      <div className="shrink-0 border-t border-[#EAEAEA] bg-[#FAFAF8]/95 px-4 py-3 backdrop-blur-sm sm:px-6 lg:px-10">
        {voiceError && <p className="mx-auto mb-2 max-w-3xl text-xs text-red-600">{voiceError}</p>}
        {audioBlocked && (
          <p className="mx-auto mb-2 max-w-3xl text-xs text-amber-700">
            Browser blocked automatic audio playback. Click Listen on a reply to enable audio.
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!sending && composerText.trim()) {
              stopSpeaking();
              onSend();
            }
          }}
          className={`mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border bg-white p-2 shadow-composer transition ${
            isListening
              ? 'border-[#FF5C24] ring-2 ring-[#FFE4D9]'
              : 'border-[#EAEAEA] focus-within:border-[#FF5C24]'
          }`}
        >
          <textarea
            rows={1}
            value={isListening && liveTranscript ? liveTranscript : composerText}
            onChange={(e) => {
              setComposerText(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!sending && composerText.trim()) {
                  stopSpeaking();
                  onSend();
                }
              }
            }}
            placeholder={
              isListening
                ? `Listening (${voiceLang === 'hi-IN' ? 'Hindi' : 'English'})… speak naturally`
                : 'Ask Genie to find dishes, edit your cart, or place your order…'
            }
            className="max-h-[120px] min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm text-[#161616] placeholder:text-[#A1A1AA] focus:outline-none"
          />

          <button
            type="button"
            onClick={() => setVoiceLang(voiceLang === 'en-IN' ? 'hi-IN' : 'en-IN')}
            title="Switch voice language (English / Hindi)"
            className="flex h-10 shrink-0 items-center rounded-xl border border-[#EAEAEA] px-2 text-[11px] font-semibold text-[#52525B] hover:bg-[#FAFAF8]"
          >
            {voiceLang === 'en-IN' ? 'EN' : 'HI'}
          </button>

          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={voiceActive ? 'Stop voice conversation' : 'Start voice conversation'}
            title={voiceActive ? 'Stop voice conversation' : 'Start voice conversation'}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
              voiceActive
                ? 'bg-[#FF5C24] text-white'
                : 'border border-[#EAEAEA] text-[#52525B] hover:bg-[#FFF3EE] hover:text-[#C83D0B]'
            }`}
          >
            {voiceActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          {sending ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop generation"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#161616] text-white hover:bg-black"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!composerText.trim()}
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C83D0B] text-white transition hover:bg-[#B03408] disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          )}
        </form>
        {voiceActive && (
          <p className="mx-auto mt-1.5 max-w-3xl text-center text-[11px] font-medium text-[#C83D0B]">
            {voiceState === 'LISTENING' && 'Listening… speak naturally (auto-sends)'}
            {voiceState === 'TRANSCRIBING' &&
              (liveTranscript ? `Heard: “${liveTranscript}”` : 'Transcribing…')}
            {(voiceState === 'SUBMITTING' || voiceState === 'PROCESSING') &&
              'Genie is working on your request…'}
            {voiceState === 'SPEAKING' && 'Genie is speaking… tap mic to stop'}
          </p>
        )}
      </div>
    </div>
  );
}
