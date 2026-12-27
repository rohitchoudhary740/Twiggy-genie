export type GenieState =
  | 'idle'
  | 'greeting'
  | 'listening'
  | 'thinking'
  | 'searching'
  | 'recommending'
  | 'speaking'
  | 'awaiting_confirmation'
  | 'warning'
  | 'order_placed'
  | 'preparing'
  | 'delivered'
  | 'error';

interface GenieAvatarProps {
  state?: GenieState;
  size?: number;
  className?: string;
}

const EYE_COLORS: Record<GenieState, string> = {
  idle: '#38BDF8',
  greeting: '#4ADE80',
  listening: '#FB923C',
  thinking: '#A78BFA',
  searching: '#38BDF8',
  recommending: '#4ADE80',
  speaking: '#4ADE80',
  awaiting_confirmation: '#FBBF24',
  warning: '#F59E0B',
  order_placed: '#22C55E',
  preparing: '#FB923C',
  delivered: '#22C55E',
  error: '#F87171',
};

export function GenieAvatar({ state = 'idle', size = 40, className = '' }: GenieAvatarProps) {
  const eyeColor = EYE_COLORS[state] ?? '#38BDF8';
  const isError = state === 'error';
  const isListening = state === 'listening';
  const isSpeaking = state === 'speaking';
  const isHappy = state === 'order_placed' || state === 'delivered' || state === 'greeting';
  const isBusy = state === 'thinking' || state === 'searching' || state === 'preparing';

  return (
    <div
      className={`genie-avatar relative inline-flex shrink-0 items-center justify-center select-none ${
        isHappy ? 'genie-celebrate' : isListening ? 'genie-listen' : isError ? '' : 'genie-float'
      } ${className}`}
      style={{ width: size, height: size }}
      data-genie-state={state}
      role="img"
      aria-label={`Twiggy Genie assistant (${state.replace('_', ' ')})`}
    >
      <svg viewBox="0 0 120 120" width={size} height={size} fill="none">
        <defs>
          <linearGradient id="genieShell" x1="20" y1="24" x2="100" y2="104" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="65%" stopColor="#FFF5F0" />
            <stop offset="100%" stopColor="#FFD9C8" />
          </linearGradient>
          <linearGradient id="genieOrange" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF7A45" />
            <stop offset="100%" stopColor="#E0430D" />
          </linearGradient>
          <linearGradient id="genieVisor" x1="30" y1="42" x2="90" y2="82" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
        </defs>

        {/* Ground shadow */}
        <ellipse cx="60" cy="112" rx="26" ry="5" fill="#161616" opacity="0.1" className="genie-shadow" />

        {/* Listening halo */}
        {isListening && (
          <circle
            cx="60"
            cy="64"
            r="46"
            stroke="#FF5C24"
            strokeWidth="3"
            opacity="0.35"
            className="animate-ping"
          />
        )}

        {/* Chef hat */}
        <g className={isBusy ? 'genie-hat-bob' : ''}>
          <path
            d="M42 36 C36 30, 40 16, 51 18 C55 11, 65 11, 69 18 C80 16, 84 30, 78 36 Z"
            fill="#FFFFFF"
            stroke="#EAEAEA"
            strokeWidth="2"
          />
          <rect x="43" y="31" width="34" height="8" rx="4" fill="url(#genieOrange)" />
        </g>

        {/* Left & Right waving hands */}
        <g className={isHappy ? 'genie-hand-left-wave' : ''}>
          <circle cx="17" cy="70" r="8" fill="url(#genieOrange)" />
          <circle cx="17" cy="69" r="3" fill="#FFFFFF" opacity="0.45" />
        </g>
        <g className={isHappy ? 'genie-hand-right-wave' : ''}>
          <circle cx="103" cy="70" r="8" fill="url(#genieOrange)" />
          <circle cx="103" cy="69" r="3" fill="#FFFFFF" opacity="0.45" />
        </g>

        {/* Ears / side pods */}
        <rect x="20" y="54" width="10" height="22" rx="5" fill="url(#genieOrange)" />
        <rect x="90" y="54" width="10" height="22" rx="5" fill="url(#genieOrange)" />

        {/* Main rounded shell */}
        <rect
          x="26"
          y="37"
          width="68"
          height="58"
          rx="26"
          fill="url(#genieShell)"
          stroke="#FFD0BA"
          strokeWidth="2.5"
        />

        {/* Digital glass visor */}
        <rect x="34" y="47" width="52" height="36" rx="14" fill="url(#genieVisor)" />
        {/* Visor highlight */}
        <path
          d="M42 52 C52 49, 66 49, 76 52"
          stroke="#FFFFFF"
          strokeOpacity="0.18"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Eyes */}
        {isError ? (
          <>
            <path d="M44 59 L52 67 M52 59 L44 67" stroke={eyeColor} strokeWidth="3.2" strokeLinecap="round" />
            <path d="M68 59 L76 67 M76 59 L68 67" stroke={eyeColor} strokeWidth="3.2" strokeLinecap="round" />
          </>
        ) : isHappy ? (
          <>
            <path d="M42 64 Q48 56 54 64" stroke={eyeColor} strokeWidth="3.5" strokeLinecap="round" fill="none" />
            <path d="M66 64 Q72 56 78 64" stroke={eyeColor} strokeWidth="3.5" strokeLinecap="round" fill="none" />
          </>
        ) : (
          <g className="genie-blink">
            <rect x="43" y="57" width="10" height="12" rx="5" fill={eyeColor} />
            <rect x="67" y="57" width="10" height="12" rx="5" fill={eyeColor} />
            <circle cx="46" cy="60" r="2" fill="#FFFFFF" opacity="0.85" />
            <circle cx="70" cy="60" r="2" fill="#FFFFFF" opacity="0.85" />
          </g>
        )}

        {/* Mouth / Speaking equalizer */}
        {isSpeaking ? (
          <g className="genie-mouth-speak">
            <rect x="50" y="72" width="4" height="6" rx="2" fill={eyeColor} />
            <rect x="56" y="70" width="4" height="10" rx="2" fill={eyeColor} />
            <rect x="62" y="71" width="4" height="8" rx="2" fill={eyeColor} />
            <rect x="68" y="73" width="4" height="5" rx="2" fill={eyeColor} />
          </g>
        ) : isError ? (
          <path d="M51 77 Q60 72 69 77" stroke={eyeColor} strokeWidth="2.8" strokeLinecap="round" fill="none" />
        ) : (
          <path
            d={isHappy ? 'M49 71 Q60 80 71 71' : 'M52 74 Q60 78 68 74'}
            stroke={eyeColor}
            strokeWidth="2.8"
            strokeLinecap="round"
            fill="none"
          />
        )}

        {/* Chest accent pill */}
        <rect x="50" y="88" width="20" height="4" rx="2" fill="url(#genieOrange)" opacity="0.85" />
      </svg>
    </div>
  );
}
