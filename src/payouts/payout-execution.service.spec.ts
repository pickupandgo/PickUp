import type { AppConfig } from '../config/app-config';
import type { PrismaService } from '../prisma/prisma.service';
import { PayoutExecutionService } from './payout-execution.service';
import type { PayoutGateway } from './payout.gateway';
import type { PayoutStatusService } from './payout-status.service';

function setup() {
  const payout = { id: 'payout-id', status: 'SUBMITTING', providerPayoutId: null };
  const prisma = {
    driverPayout: {
      findUnique: jest.fn().mockResolvedValue(payout),
      findUniqueOrThrow: jest.fn().mockResolvedValue(payout),
    },
    adminAction: { create: jest.fn().mockResolvedValue(undefined) },
  };
  const gateway = {
    enabled: true,
    findPayoutByReference: jest.fn().mockResolvedValue(null),
    createPayout: jest.fn(),
  };
  const status = { apply: jest.fn() };
  const service = new PayoutExecutionService(
    prisma as unknown as PrismaService,
    gateway as unknown as PayoutGateway,
    status as unknown as PayoutStatusService,
    {} as AppConfig,
  );
  const submit = jest
    .spyOn(service, 'submit')
    .mockResolvedValue({ payoutId: payout.id, result: 'SUBMITTED' });
  return { service, payout, gateway, status, submit };
}

describe('Payout status refresh', () => {
  it('looks up a missing submitting payout without sending a transfer', async () => {
    const { service, payout, gateway, submit } = setup();

    await expect(service.sync(payout.id, 'admin-id', 'refresh')).resolves.toEqual({
      payout,
      outcome: 'NOT_FOUND_AT_PROVIDER',
    });
    expect(gateway.findPayoutByReference).toHaveBeenCalledWith(payout.id);
    expect(submit).not.toHaveBeenCalled();
    expect(gateway.createPayout).not.toHaveBeenCalled();
  });

  it('applies a provider status when one is found', async () => {
    const { service, payout, gateway, status, submit } = setup();
    const provider = { id: 'pout_test', status: 'processed' };
    gateway.findPayoutByReference.mockResolvedValue(provider);
    status.apply.mockResolvedValue({
      payout: { ...payout, status: 'PROCESSED' },
      outcome: 'APPLIED',
    });

    await expect(service.sync(payout.id, 'admin-id', 'refresh')).resolves.toMatchObject({
      payout: { status: 'PROCESSED' },
      outcome: 'APPLIED',
    });
    expect(status.apply).toHaveBeenCalledWith(payout.id, provider, 'ADMIN_SYNC');
    expect(submit).not.toHaveBeenCalled();
  });

  it('preserves explicit recovery on the existing sync path', async () => {
    const { service, payout, submit } = setup();

    await expect(service.sync(payout.id, 'admin-id')).resolves.toMatchObject({
      outcome: 'RESUBMITTED_SUBMITTED',
    });
    expect(submit).toHaveBeenCalledWith(payout.id);
  });
});
