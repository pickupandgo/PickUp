import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { Principal, SignedInIdentity } from '../auth/principal';
import { AppError, notFound } from '../common/errors/app-error';
import { ErrorCode } from '../common/errors/error-codes';
import { PrismaService } from '../prisma/prisma.service';
import { DocumentStorageService } from './document-storage.service';

const receiptFields = {
  inboxReference: true,
  verifiedAt: true,
  purgeAfter: true,
  completedAt: true,
} as const;

function receipt(request: {
  inboxReference: string;
  verifiedAt: Date;
  purgeAfter: Date | null;
  completedAt: Date | null;
} | null) {
  if (!request) return null;
  return {
    reference: request.inboxReference,
    requestedAt: request.verifiedAt,
    state: request.completedAt ? 'COMPLETED' : request.purgeAfter ? 'PROCESSING' : 'REQUESTED',
  } as const;
}

const blockers: Readonly<Partial<Record<string, readonly [ErrorCode, string]>>> = {
  CASE_REQUIRED: [
    ErrorCode.PARTNER_DELETION_CASE_REQUIRED,
    'Record the verified inbox request first.',
  ],
  ACTIVE_TRIP: [
    ErrorCode.PARTNER_DELETION_ACTIVE_TRIP,
    'Resolve the active trip before deleting this Partner account.',
  ],
  WALLET_OPEN: [
    ErrorCode.PARTNER_DELETION_WALLET_OPEN,
    'Resolve the wallet balance or pending top-up before deletion.',
  ],
  FINANCE_OPEN: [
    ErrorCode.PARTNER_DELETION_FINANCE_OPEN,
    'Resolve outstanding earnings, payouts, bank changes, collections, refunds or disputes before deletion.',
  ],
  PROVIDER_REVIEW_REQUIRED: [
    ErrorCode.PARTNER_DELETION_PROVIDER_REVIEW,
    'Record the provider privacy review reference before deletion.',
  ],
};

@Injectable()
export class PartnerDeletionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: DocumentStorageService,
  ) {}

  async status(driverId: string) {
    const driver = await this.prisma.driver.findUnique({
      where: { id: driverId },
      select: {
        userId: true,
        deletionCase: {
          select: {
            ...receiptFields,
            verifiedByUserId: true,
            providerReviewReference: true,
          },
        },
        user: { select: { customer: { select: { id: true } } } },
      },
    });
    if (!driver) throw notFound(ErrorCode.DRIVER_NOT_FOUND, 'Driver not found');
    const deletion = driver.deletionCase;
    const request = deletion && {
      inboxReference: deletion.inboxReference,
      verifiedAt: deletion.verifiedAt,
      providerReviewReference: deletion.providerReviewReference,
      purgeAfter: deletion.purgeAfter,
      completedAt: deletion.completedAt,
      source: deletion.verifiedByUserId === driver.userId ? 'APP' : 'INBOX',
    };
    return { request, hasCustomerAccount: Boolean(driver.user.customer) };
  }

  async ownerStatus(identity: SignedInIdentity) {
    const record = await this.prisma.authIdentity.findUnique({
      where: { provider_subject: { provider: identity.provider, subject: identity.subject } },
      select: {
        user: { select: { status: true, driver: { select: { deletionCase: { select: receiptFields } } } } },
      },
    });
    const user = record?.user;
    if (!user?.driver || (user.status !== 'ACTIVE' && !user.driver.deletionCase)) {
      throw notFound(ErrorCode.DRIVER_NOT_FOUND, 'No Partner account is linked to this sign-in');
    }
    return { request: receipt(user.driver.deletionCase) };
  }

  async requestFromApp(principal: Principal) {
    const driverId = principal.driver?.id;
    if (!driverId) throw notFound(ErrorCode.DRIVER_NOT_FOUND, 'Driver not found');

    // The authenticated owner already confirmed their intent. Keep one case per Driver,
    // including when the request races with an inbox case or the network retries the POST.
    const where = { driverId };
    const select = receiptFields;
    let request = await this.prisma.partnerDeletionCase.findUnique({ where, select });
    if (!request) {
      try {
        request = await this.prisma.partnerDeletionCase.create({
          data: { driverId, inboxReference: `APP-${randomUUID()}`, verifiedByUserId: principal.userId },
          select,
        });
      } catch (error) {
        if ((error as { code?: string }).code !== 'P2002') throw error;
        request = await this.prisma.partnerDeletionCase.findUniqueOrThrow({ where, select });
      }
    }
    return { request: receipt(request) };
  }

  async record(
    driverId: string,
    adminId: string,
    inboxReference: string,
    providerReviewReference?: string,
  ) {
    const { request } = await this.status(driverId);
    if (request && request.inboxReference !== inboxReference) {
      throw new AppError(
        ErrorCode.CONFLICT,
        HttpStatus.CONFLICT,
        'A different request is already recorded for this Partner account.',
      );
    }
    try {
      if (!request) {
        await this.prisma.partnerDeletionCase.create({
          data: { driverId, inboxReference, verifiedByUserId: adminId, providerReviewReference },
        });
      } else if (providerReviewReference && !request.providerReviewReference) {
        await this.prisma.partnerDeletionCase.updateMany({
          where: { driverId, providerReviewReference: null, purgeAfter: null },
          data: { providerReviewReference },
        });
      }
    } catch (error) {
      if ((error as { code?: string }).code !== 'P2002') throw error;
      const existing = await this.status(driverId);
      if (existing.request?.inboxReference === inboxReference) return existing;
      throw new AppError(
        ErrorCode.CONFLICT,
        HttpStatus.CONFLICT,
        'This inbox reference or Partner account already has a recorded request.',
      );
    }
    return this.status(driverId);
  }

  async fulfill(driverId: string, adminId: string) {
    const [result] = await this.prisma.$queryRaw<{ outcome: string }[]>`
      SELECT begin_partner_deletion(${driverId}::uuid, ${adminId}::uuid) AS outcome`;
    const outcome = result?.outcome ?? '';
    if (outcome !== 'READY') {
      const [code, message] = blockers[outcome] ?? [
        ErrorCode.CONFLICT,
        'Deletion could not be started.',
      ];
      throw new AppError(code, HttpStatus.CONFLICT, message);
    }
    const state = await this.status(driverId);
    const request = state.request;
    if (!request?.purgeAfter || request.completedAt || request.purgeAfter > new Date())
      return state;

    const [kyc, vehicle] = await Promise.all([
      this.prisma.kycDocument.findMany({
        where: { application: { driverId } },
        select: { storageKey: true },
      }),
      this.prisma.vehicleDocument.findMany({
        where: { vehicle: { driverId }, storageKey: { not: null } },
        select: { storageKey: true },
      }),
    ]);
    try {
      for (const { storageKey } of [...kyc, ...vehicle]) {
        if (storageKey) await this.storage.removeOnboardingDocument(driverId, storageKey);
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        ErrorCode.DOCUMENT_STORAGE_UNAVAILABLE,
        HttpStatus.SERVICE_UNAVAILABLE,
        'Private document cleanup could not be confirmed. Retry after checking storage permissions.',
      );
    }
    await this.prisma
      .$queryRaw`SELECT complete_partner_deletion(${driverId}::uuid, ${adminId}::uuid)`;
    return this.status(driverId);
  }
}
