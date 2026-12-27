import { GenieAvatar } from './GenieAvatar.tsx';

interface GenieAssistantProps {
  onOpen: () => void;
  hasCartOffset?: boolean;
}

/**
 * Compact floating "Ask Genie" button shown on Discover, Orders, and Profile views.
 * Positioned safely so it never overlaps checkout controls.
 */
export function GenieAssistant({ onOpen, hasCartOffset }: GenieAssistantProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Ask Genie"
      className={`fixed bottom-6 z-20 inline-flex items-center gap-2 rounded-full border border-[#FFD0BA] bg-white py-1.5 pl-1.5 pr-4 text-xs font-bold text-[#161616] shadow-lg transition hover:-translate-y-0.5 hover:border-[#FF5C24] hover:shadow-xl ${
        hasCartOffset ? 'right-6 xl:right-[372px]' : 'right-6'
      }`}
    >
      <GenieAvatar state="idle" size={34} />
      <span>Ask Genie</span>
    </button>
  );
}
