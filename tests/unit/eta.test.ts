import { describe, expect, it } from 'vitest';
import {
  OFFICIAL_CITIES,
  calculateDeliveryEta,
  calculateHaversineDistanceKm,
  calculateTravelMinutes,
  resolveCityCoordinates,
} from '@twiggy/shared';

describe('Delivery ETA Engine', () => {
  it('provides deterministic coordinates for all 6 official cities', () => {
    for (const city of OFFICIAL_CITIES) {
      const coords = resolveCityCoordinates(city);
      expect(coords.city).toBe(city);
      expect(coords.latitude).toBeTypeOf('number');
      expect(coords.longitude).toBeTypeOf('number');
    }
  });

  it('calculates travelMinutes using ceil(distanceKm / 20 * 60)', () => {
    expect(calculateTravelMinutes(0, 20)).toBe(0);
    expect(calculateTravelMinutes(10, 20)).toBe(30);
    expect(calculateTravelMinutes(1, 20)).toBe(3);
    expect(calculateTravelMinutes(1.1, 20)).toBe(4);
  });

  it('computes Haversine distance accurately', () => {
    const d = calculateHaversineDistanceKm(
      { latitude: 12.9716, longitude: 77.5946 },
      { latitude: 12.9716, longitude: 77.5946 },
    );
    expect(d).toBe(0);

    const d2 = calculateHaversineDistanceKm(
      { latitude: 12.968, longitude: 77.5871 },
      { latitude: 13.04221, longitude: 77.61355 },
    );
    expect(d2).toBeGreaterThan(8);
    expect(d2).toBeLessThan(9.5);
  });

  it('uses max(prepMinutes) + travelMinutes for multi-dish carts', () => {
    const eta = calculateDeliveryEta({
      restaurantCoords: { latitude: 12.968, longitude: 77.5871 },
      userCoords: { latitude: 12.968, longitude: 77.5871 },
      prepMinutesList: [10, 28, 15],
      speedKmph: 20,
    });
    expect(eta.distanceKm).toBe(0);
    expect(eta.travelMinutes).toBe(0);
    expect(eta.prepMinutes).toBe(28);
    expect(eta.estimatedDeliveryMinutes).toBe(28);
  });
});
