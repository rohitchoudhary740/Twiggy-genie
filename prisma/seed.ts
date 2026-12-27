import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient, VegType } from '@prisma/client';
import 'dotenv/config';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

const dataDir = path.resolve(process.cwd(), 'data');

export async function seedDatabase(prisma: PrismaClient): Promise<{
  restaurantsSeeded: number;
  dishesSeeded: number;
}> {
  const restaurants: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8'),
  );
  const dishes: RawDish[] = JSON.parse(fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf8'));

  await prisma.restaurant.createMany({
    data: restaurants.map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    })),
    skipDuplicates: true,
  });

  const BATCH_SIZE = 500;
  for (let i = 0; i < dishes.length; i += BATCH_SIZE) {
    const batch = dishes.slice(i, i + BATCH_SIZE);
    await prisma.dish.createMany({
      data: batch.map((d) => ({
        id: d.id,
        restaurantId: d.restaurant_id,
        name: d.name,
        vegType: d.veg_type as VegType,
        jainFriendly: d.jain_friendly,
        spiceLevel: d.spice_level,
        allergens: d.allergens,
        pricePaise: Math.round(d.price * 100),
        prepMinutes: d.prep_minutes,
        rating: d.rating,
      })),
      skipDuplicates: true,
    });
  }

  return {
    restaurantsSeeded: restaurants.length,
    dishesSeeded: dishes.length,
  };
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('ERROR: DATABASE_URL is not set. Configure .env before running db:seed.');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const result = await seedDatabase(prisma);
    console.log(
      `Seed complete (idempotent): ${result.restaurantsSeeded} restaurants, ${result.dishesSeeded} dishes.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

if (isDirectRun) {
  main().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
