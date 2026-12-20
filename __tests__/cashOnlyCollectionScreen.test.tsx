import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { CollectPaymentScreen } from '../src/screens/trip/CollectPaymentScreen';
import { PaymentsApiError } from '../src/services/payments/paymentsErrors';

let mockQrEnabled = false;
const mockStart = jest.fn();
const mockTrip = {
  tripId: 'trip', externalRef: 'test', status: 'DROP_PROGRESS',
  payment: { collectionStage: 'DELIVERY', farePaise: 5000, platformFeePaise: 500, stops: [] },
};
jest.mock('../src/config/env', () => ({ env: { get QR_COLLECTION_ENABLED() { return mockQrEnabled; } } }));
jest.mock('../src/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('@react-navigation/native', () => ({
  usePreventRemove: jest.fn(),
  useFocusEffect: (effect: any) => require('react').useEffect(effect, [effect]),
}));
jest.mock('../src/services/payments', () => ({ getPaymentsApi: () => ({
  getWallet: async () => ({ balancePaise: 10000 }), getTrip: async () => mockTrip,
  startCollection: mockStart,
}) }));
jest.mock('../src/services/payments/collectionFlow', () => ({
  collectAvailability: () => ({ kind: 'open', stage: 'DELIVERY', stopSequence: 1, amountPaise: 5000, cashFeePaise: 500 }),
  cashShortfallPaise: () => 0, requiredFeePaise: () => null, shouldReuseKey: () => false,
}));

beforeEach(() => { mockQrEnabled = false; mockStart.mockReset(); });

test('cash-only configuration explains unavailable QR and keeps cash available', async () => {
  let view!: Renderer.ReactTestRenderer;
  await act(async () => { view = Renderer.create(<CollectPaymentScreen navigation={{} as any} route={{ params: { tripId: 'trip' } } as any} />); });
  expect(JSON.stringify(view.toJSON())).toContain('cash-only environment');
  expect(view.root.findAllByProps({ accessibilityLabel: 'collect.qr' })).toHaveLength(0);
  expect(view.root.findAllByProps({ accessibilityLabel: 'collect.cash' }).length).toBeGreaterThan(0);
  expect(mockStart).not.toHaveBeenCalled();
  act(() => view.unmount());
});

test('a server-disabled response removes QR and leaves the cash action', async () => {
  mockQrEnabled = true;
  mockStart.mockRejectedValue(new PaymentsApiError('PAYMENT_PROVIDER_DISABLED', '', 503));
  let view!: Renderer.ReactTestRenderer;
  await act(async () => { view = Renderer.create(<CollectPaymentScreen navigation={{} as any} route={{ params: { tripId: 'trip' } } as any} />); });
  await act(async () => { view.root.findAllByProps({ accessibilityLabel: 'collect.qr' }).find(x => x.props.onPress)!.props.onPress(); });
  expect(mockStart).toHaveBeenCalledTimes(1);
  expect(view.root.findAllByProps({ accessibilityLabel: 'collect.qr' })).toHaveLength(0);
  expect(view.root.findAllByProps({ accessibilityLabel: 'collect.cash' }).length).toBeGreaterThan(0);
  act(() => view.unmount());
});
