export type MealPeriod = 'morning' | 'afternoon' | 'evening' | 'night' | 'late_night';

export interface TimeAwareContext {
  period: MealPeriod;
  hourIst: number;
  label: string;
  greeting: string;
  preferredKeywords: string[];
}

/**
 * Computes Asia/Kolkata meal period using an injectable clock for deterministic tests.
 */
export function getAsiaKolkataTimeContext(now: Date = new Date()): TimeAwareContext {
  const formatter = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hour12: false,
  });
  const hourRaw = Number(formatter.format(now));
  const hourIst = Number.isFinite(hourRaw) ? hourRaw % 24 : 12;

  if (hourIst >= 5 && hourIst < 11) {
    return {
      period: 'morning',
      hourIst,
      label: 'Breakfast',
      greeting: 'Good morning',
      preferredKeywords: ['idli', 'dosa', 'upma', 'poha', 'paratha', 'utthapam', 'chole', 'breakfast', 'chai'],
    };
  }
  if (hourIst >= 11 && hourIst < 16) {
    return {
      period: 'afternoon',
      hourIst,
      label: 'Lunch',
      greeting: 'Good afternoon',
      preferredKeywords: ['thali', 'biryani', 'rice', 'dal', 'roti', 'curry', 'meal', 'pulao', 'bowl'],
    };
  }
  if (hourIst >= 16 && hourIst < 19) {
    return {
      period: 'evening',
      hourIst,
      label: 'Evening Snacks',
      greeting: 'Good evening',
      preferredKeywords: ['chaat', 'samosa', 'pakora', 'tikka', 'roll', 'burger', 'sandwich', 'fries', 'momos'],
    };
  }
  if (hourIst >= 19 && hourIst < 23) {
    return {
      period: 'night',
      hourIst,
      label: 'Dinner',
      greeting: 'Good evening',
      preferredKeywords: ['paneer', 'biryani', 'naan', 'roti', 'curry', 'masala', 'thali', 'noodles', 'pasta'],
    };
  }
  return {
    period: 'late_night',
    hourIst,
    label: 'Late Night',
    greeting: 'Still hungry',
    preferredKeywords: ['biryani', 'roll', 'noodles', 'burger', 'fried rice', 'paratha', 'pizza'],
  };
}

/**
 * Soft ranking boost (0 to 0.15) for dishes fitting the current IST meal period.
 * Never overrides explicit user requests or hard safety/budget filters.
 */
export function computeTimeRelevanceBoost(dishName: string, context: TimeAwareContext): number {
  const lower = dishName.toLowerCase();
  return context.preferredKeywords.some((kw) => lower.includes(kw)) ? 0.15 : 0;
}
