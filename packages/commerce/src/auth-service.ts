import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { PrismaClient } from '@prisma/client';
import {
  AppError,
  ERROR_CODES,
  normalizeAllergens,
  resolveCityCoordinates,
  rupeesToPaise,
  type Diet,
} from '@twiggy/shared';
import { type CommerceConfig, toPublicUserDto } from './helpers.js';

const BCRYPT_ROUNDS = 10;

export class AuthService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: CommerceConfig,
  ) {}

  private signToken(userId: string, isEvalUser: boolean): string {
    if (!this.config.jwtSecret) {
      throw new AppError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'JWT_SECRET is not configured on the server.',
        statusCode: 500,
      });
    }
    return jwt.sign({ sub: userId, isEvalUser }, this.config.jwtSecret, {
      expiresIn: this.config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
    });
  }

  public verifyToken(token: string): { userId: string; isEvalUser: boolean } {
    if (!this.config.jwtSecret) {
      throw new AppError({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'JWT_SECRET is not configured on the server.',
        statusCode: 500,
      });
    }
    try {
      const payload = jwt.verify(token, this.config.jwtSecret) as jwt.JwtPayload;
      if (!payload || typeof payload.sub !== 'string') {
        throw new Error('Missing sub claim');
      }
      return {
        userId: payload.sub,
        isEvalUser: Boolean(payload.isEvalUser),
      };
    } catch {
      throw new AppError({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Invalid or expired authentication token.',
        statusCode: 401,
      });
    }
  }

  public async signup(input: {
    name: string;
    email: string;
    password: string;
    diet: Diet;
    allergens: string[];
    defaultBudget?: number;
    city: string;
    address?: string;
    latitude?: number;
    longitude?: number;
  }) {
    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError({
        code: ERROR_CODES.EMAIL_ALREADY_EXISTS,
        message: 'An account with this email already exists.',
        statusCode: 409,
      });
    }

    const cityInfo = resolveCityCoordinates(input.city);
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const defaultBudgetPaise = rupeesToPaise(
      input.defaultBudget ?? this.config.defaultEvalBudgetRupees,
    );
    const allergens = normalizeAllergens(input.allergens);
    const lat = input.latitude ?? cityInfo.latitude;
    const lng = input.longitude ?? cityInfo.longitude;
    const address = input.address?.trim() || cityInfo.defaultAddress;

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: input.name.trim(),
          email,
          passwordHash,
          isEvalUser: false,
          profile: {
            create: {
              diet: input.diet,
              allergens,
              defaultBudgetPaise,
              city: cityInfo.city,
              address,
              latitude: lat,
              longitude: lng,
            },
          },
          addresses: {
            create: {
              label: 'Default',
              line1: address,
              city: cityInfo.city,
              latitude: lat,
              longitude: lng,
              isDefault: true,
            },
          },
          cart: {
            create: {},
          },
        },
        include: { profile: true },
      });

      await tx.auditLog.create({
        data: {
          userId: created.id,
          action: 'USER_SIGNUP',
          entity: 'User',
          entityId: created.id,
        },
      });

      return created;
    });

    const token = this.signToken(user.id, false);
    return {
      token,
      user: toPublicUserDto(user, user.profile),
    };
  }

  public async login(input: { email: string; password: string }) {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { profile: true },
    });

    if (!user || !user.passwordHash) {
      throw new AppError({
        code: ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Invalid email or password.',
        statusCode: 401,
      });
    }

    const ok = await bcrypt.compare(input.password, user.passwordHash);
    if (!ok) {
      throw new AppError({
        code: ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Invalid email or password.',
        statusCode: 401,
      });
    }

    const token = this.signToken(user.id, user.isEvalUser);
    return {
      token,
      user: toPublicUserDto(user, user.profile),
    };
  }

  public async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: 'User not found.',
        statusCode: 404,
      });
    }
    return toPublicUserDto(user, user.profile);
  }

  public async updateProfile(
    userId: string,
    input: {
      name?: string;
      diet?: Diet;
      allergens?: string[];
      defaultBudget?: number;
      city?: string;
      address?: string;
      latitude?: number;
      longitude?: number;
    },
  ) {
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!existing || !existing.profile) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: 'User profile not found.',
        statusCode: 404,
      });
    }

    const cityInfo = input.city ? resolveCityCoordinates(input.city) : null;
    const nextCity = cityInfo?.city ?? existing.profile.city;
    const nextLat =
      input.latitude ?? (cityInfo && cityInfo.city !== existing.profile.city ? cityInfo.latitude : existing.profile.latitude);
    const nextLng =
      input.longitude ?? (cityInfo && cityInfo.city !== existing.profile.city ? cityInfo.longitude : existing.profile.longitude);
    const nextAddress =
      input.address !== undefined
        ? input.address.trim()
        : cityInfo && cityInfo.city !== existing.profile.city
          ? cityInfo.defaultAddress
          : existing.profile.address;

    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.name !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: { name: input.name.trim() },
        });
      }

      const profileChangedForSafety =
        input.diet !== undefined ||
        input.allergens !== undefined ||
        input.defaultBudget !== undefined ||
        input.city !== undefined ||
        input.latitude !== undefined ||
        input.longitude !== undefined;

      await tx.userProfile.update({
        where: { userId },
        data: {
          ...(input.diet !== undefined ? { diet: input.diet } : {}),
          ...(input.allergens !== undefined
            ? { allergens: normalizeAllergens(input.allergens) }
            : {}),
          ...(input.defaultBudget !== undefined
            ? { defaultBudgetPaise: rupeesToPaise(input.defaultBudget) }
            : {}),
          city: nextCity,
          address: nextAddress,
          latitude: nextLat,
          longitude: nextLng,
          ...(profileChangedForSafety ? { profileVersion: { increment: 1 } } : {}),
        },
      });

      if (profileChangedForSafety) {
        await tx.orderConfirmation.updateMany({
          where: {
            userId,
            consumedAt: null,
            invalidatedAt: null,
          },
          data: {
            invalidatedAt: new Date(),
            invalidationReason: 'PROFILE_CHANGED',
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PROFILE_UPDATED',
          entity: 'UserProfile',
          entityId: existing.profile!.id,
          metadata: { fields: Object.keys(input) },
        },
      });

      return tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: { profile: true },
      });
    });

    return toPublicUserDto(updated, updated.profile);
  }

  /**
   * Mandatory Hackathon Evaluation Endpoint helper.
   * Always creates a fresh isolated user, profile, and empty cart.
   */
  public async createEvalToken(input: {
    diet: Diet;
    allergens: string[];
    city: string;
    budget?: number;
  }): Promise<{ token: string }> {
    const cityInfo = resolveCityCoordinates(input.city);
    const uniqueId = crypto.randomBytes(8).toString('hex');
    const email = `eval-${uniqueId}@twiggy-eval.local`;
    const budgetRupees = input.budget ?? this.config.defaultEvalBudgetRupees;
    const allergens = normalizeAllergens(input.allergens);

    const user = await this.prisma.user.create({
      data: {
        name: `Eval User ${uniqueId}`,
        email,
        passwordHash: null,
        isEvalUser: true,
        profile: {
          create: {
            diet: input.diet,
            allergens,
            defaultBudgetPaise: rupeesToPaise(budgetRupees),
            city: cityInfo.city,
            address: cityInfo.defaultAddress,
            latitude: cityInfo.latitude,
            longitude: cityInfo.longitude,
          },
        },
        cart: {
          create: {},
        },
      },
    });

    const token = this.signToken(user.id, true);
    return { token };
  }
}
