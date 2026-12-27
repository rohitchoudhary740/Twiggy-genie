import 'dotenv/config';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../apps/server/src/app.js';
import { seedDatabase } from '../../prisma/seed.js';

const testDbUrl = process.env.TEST_DATABASE_URL;
const describeWithDb = testDbUrl ? describe : describe.skip;

describeWithDb('Twiggy Genie API Integration Tests (PostgreSQL)', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-at-least-32-chars-long';
    prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    await prisma.$connect();
    await seedDatabase(prisma);
    app = createApp({
      prisma,
      config: {
        jwtSecret: process.env.JWT_SECRET,
        confirmationTtlSeconds: 2,
        lifecycleTimingsSeconds: {
          ACCEPTED: 1,
          PREPARING: 2,
          OUT_FOR_DELIVERY: 3,
          DELIVERED: 4,
        },
      },
    });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  it('health endpoint reports connected database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.database).toBe('connected');
  });

  it('supports signup, login, and protected /me', async () => {
    const email = `user-${Date.now()}@example.com`;
    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Alice',
      email,
      password: 'StrongPassword123!',
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      defaultBudget: 1000,
    });
    expect(signup.status).toBe(201);
    expect(signup.body.token).toBeTruthy();
    expect(signup.body.user.passwordHash).toBeUndefined();

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'StrongPassword123!' });
    expect(login.status).toBe(200);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email);
  });

  it('rejects unauthenticated access to protected endpoints', async () => {
    const res = await request(app).get('/api/cart');
    expect(res.status).toBe(401);
  });

  it('creates fresh isolated users per POST /api/eval/token call', async () => {
    const t1 = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 1500 });
    const t2 = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'nonveg', allergens: [], city: 'Mumbai', budget: 2000 });

    expect(t1.status).toBe(201);
    expect(t2.status).toBe(201);
    expect(t1.body.token).not.toBe(t2.body.token);

    const me1 = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${t1.body.token}`);
    const me2 = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${t2.body.token}`);
    expect(me1.body.user.id).not.toBe(me2.body.user.id);
  });

  it('enforces cross-user order and confirmation isolation', async () => {
    const a = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 5000 });
    const b = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 5000 });

    const dish = await prisma.dish.findFirstOrThrow({
      where: { restaurant: { city: 'Bengaluru', isOpen: true } },
    });

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${a.body.token}`)
      .send({ dishId: dish.id, quantity: 1 });

    const preview = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${a.body.token}`)
      .send({});
    expect(preview.status).toBe(200);

    // User B tries to use User A's confirmationId
    const hijack = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${b.body.token}`)
      .send({ confirmationId: preview.body.preview.confirmationId });
    expect(hijack.status).toBe(403);

    // User A places order and prevents concurrent duplicate order creation
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${a.body.token}`)
        .send({ confirmationId: preview.body.preview.confirmationId }),
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${a.body.token}`)
        .send({ confirmationId: preview.body.preview.confirmationId }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const createdOrder = r1.status === 201 ? r1.body.order : r2.body.order;
    const crossRead = await request(app)
      .get(`/api/orders/${createdOrder.id}`)
      .set('Authorization', `Bearer ${b.body.token}`);
    expect(crossRead.status).toBe(403);
  });

  it('requires additional confirmation above ₹2000 and blocks order without confirmationId', async () => {
    const a = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 10000 });

    const missingConfirm = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${a.body.token}`)
      .send({});
    expect(missingConfirm.status).toBe(400);
    expect(missingConfirm.body.error.code).toBe('CONFIRMATION_REQUIRED');

    const expensiveDish = await prisma.dish.findFirstOrThrow({
      where: { restaurant: { city: 'Bengaluru', isOpen: true }, pricePaise: { gte: 40000 } },
    });

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${a.body.token}`)
      .send({ dishId: expensiveDish.id, quantity: 6 });

    const preview = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${a.body.token}`)
      .send({});
    expect(preview.body.preview.requiresAdditionalConfirmation).toBe(true);

    const blocked = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${a.body.token}`)
      .send({ confirmationId: preview.body.preview.confirmationId });
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe('ADDITIONAL_CONFIRMATION_REQUIRED');

    const allowed = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${a.body.token}`)
      .send({
        confirmationId: preview.body.preview.confirmationId,
        additionalConfirmationAcknowledged: true,
      });
    expect(allowed.status).toBe(201);
  });
});
