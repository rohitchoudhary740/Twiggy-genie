import { DEFAULT_DELIVERY_SPEED_KMPH } from './constants.js';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface EtaBreakdown {
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  estimatedDeliveryMinutes: number;
}

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Haversine great-circle distance in kilometres.
 */
export function calculateHaversineDistanceKm(from: Coordinates, to: Coordinates): number {
  const dLat = toRadians(to.latitude - from.latitude);
  const dLng = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLng / 2) * Math.sin(dLng / 2) * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

/**
 * Calculates travel time using:
 *   travelMinutes = ceil(distanceKm / speedKmph * 60)
 */
export function calculateTravelMinutes(
  distanceKm: number,
  speedKmph: number = DEFAULT_DELIVERY_SPEED_KMPH,
): number {
  if (speedKmph <= 0) {
    throw new Error('Delivery speed must be greater than 0 km/h');
  }
  if (distanceKm <= 0) return 0;
  return Math.ceil((distanceKm / speedKmph) * 60);
}

/**
 * Single dish or single-restaurant multi-dish ETA.
 * For multiple dishes in a single-restaurant cart, uses max(prepMinutes) + travelMinutes.
 */
export function calculateDeliveryEta(params: {
  restaurantCoords: Coordinates;
  userCoords: Coordinates;
  prepMinutesList: readonly number[];
  speedKmph?: number;
}): EtaBreakdown {
  const distanceKm = calculateHaversineDistanceKm(params.restaurantCoords, params.userCoords);
  const speed = params.speedKmph ?? DEFAULT_DELIVERY_SPEED_KMPH;
  const travelMinutes = calculateTravelMinutes(distanceKm, speed);
  const prepMinutes =
    params.prepMinutesList.length > 0 ? Math.max(...params.prepMinutesList) : 0;

  return {
    distanceKm,
    prepMinutes,
    travelMinutes,
    estimatedDeliveryMinutes: prepMinutes + travelMinutes,
  };
}
