import { uploadDeliveryProof, type ProofUpload } from '../src/services/trip/DeliveryProofService';
let mockUid = 'driver';
const mockRequest = jest.fn();
jest.mock('../src/services/engine/dispatch', () => ({ getCurrentDriverId: () => mockUid }));
jest.mock('../src/services/engine/engineClient', () => ({ getEngineClient: () => ({ request: mockRequest }) }));
const tripId = '11111111-1111-4111-8111-111111111111';
const stopId = '22222222-2222-4222-8222-222222222222';
const proofId = '33333333-3333-4333-8333-333333333333';
const plan = { proofId, upload: { url: 'https://storage.example/object', headers: { 'content-type': 'image/jpeg', 'content-length': '100' } } };
const originalFetch = globalThis.fetch, originalXHR = globalThis.XMLHttpRequest;
let size: number, sent: jest.Mock, headers: jest.Mock, close: jest.Mock;
const input = () => ({ tripId, stopId, uri: 'file:///photo.jpg', contentType: 'image/jpeg', onPrepared: jest.fn(), onPhase: jest.fn() });
beforeEach(() => {
  mockUid = 'driver'; size = 100; sent = jest.fn(); headers = jest.fn(); close = jest.fn();
  mockRequest.mockReset().mockResolvedValueOnce(plan).mockResolvedValue({ proofId, ready: true });
  globalThis.fetch = jest.fn(async () => ({ blob: async () => ({ size, type: 'image/jpeg', close }) })) as any;
  globalThis.XMLHttpRequest = class {
    status = 200; onload!: () => void; open = jest.fn(); setRequestHeader = headers;
    send = (blob: unknown) => { sent(blob); this.onload(); };
  } as any;
});
afterEach(() => { globalThis.fetch = originalFetch; globalThis.XMLHttpRequest = originalXHR; });
test('uploads bytes before finalization and returns only a durable proof reference', async () => {
  const value = input();
  await expect(uploadDeliveryProof(value)).resolves.toBe(`proof:${proofId}`);
  expect(sent).toHaveBeenCalledTimes(1); expect(close).toHaveBeenCalledTimes(1);
  expect(headers.mock.calls).toEqual([['content-type', 'image/jpeg']]);
  expect(mockRequest.mock.calls.map(call => call[0].path)).toEqual([`/trips/${tripId}/stops/${stopId}/proof`, `/trips/${tripId}/stops/${stopId}/proof/${proofId}/complete`]);
  expect(value.onPrepared).toHaveBeenLastCalledWith({ proofId, uploaded: true });
});
test('verification retry reuses the uploaded immutable object without another PUT', async () => {
  mockRequest.mockReset().mockResolvedValue({ proofId, ready: true });
  await expect(uploadDeliveryProof({ ...input(), previous: { proofId, uploaded: true } })).resolves.toBe(`proof:${proofId}`);
  expect(globalThis.fetch).not.toHaveBeenCalled(); expect(sent).not.toHaveBeenCalled();
});
test('failed verification preserves the uploaded handle and cannot claim success', async () => {
  mockRequest.mockReset().mockResolvedValueOnce(plan).mockRejectedValue(new Error('scanner pending'));
  let previous: ProofUpload | undefined;
  await expect(uploadDeliveryProof({ ...input(), onPrepared: value => { previous = value; } })).rejects.toThrow('scanner pending');
  expect(previous).toEqual({ proofId, uploaded: true }); expect(close).toHaveBeenCalled();
});
test('oversized and remote files cannot initiate storage access', async () => {
  size = 6 * 1024 * 1024;
  await expect(uploadDeliveryProof(input())).rejects.toThrow('5 MB');
  await expect(uploadDeliveryProof({ ...input(), uri: 'https://public.example/photo' })).rejects.toThrow('Retake');
  expect(mockRequest).not.toHaveBeenCalled(); expect(sent).not.toHaveBeenCalled();
});
test('an account switch or inactive screen fences a delayed upload plan', async () => {
  mockRequest.mockReset().mockImplementationOnce(async () => { mockUid = 'next-driver'; return plan; });
  await expect(uploadDeliveryProof(input())).rejects.toThrow('session changed');
  expect(sent).not.toHaveBeenCalled(); expect(mockRequest).toHaveBeenCalledTimes(1); expect(close).toHaveBeenCalled();
  mockUid = 'driver';
  await expect(uploadDeliveryProof({ ...input(), isCurrent: () => false })).rejects.toThrow('session changed');
});
test('an insecure storage target is rejected without sending photo bytes', async () => {
  mockRequest.mockReset().mockResolvedValue({ ...plan, upload: { ...plan.upload, url: 'http://storage.example/photo' } });
  await expect(uploadDeliveryProof(input())).rejects.toThrow('Secure photo upload');
  expect(sent).not.toHaveBeenCalled(); expect(close).toHaveBeenCalled();
});

describe('scan pending retries', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('waits for the clean result without uploading again', async () => {
    mockRequest.mockReset().mockRejectedValueOnce({ code: 'DOCUMENT_SCAN_PENDING' })
      .mockResolvedValue({ proofId, ready: true });
    const value = { ...input(), previous: { proofId, uploaded: true } };
    const result = uploadDeliveryProof(value);
    await jest.advanceTimersByTimeAsync(2000);
    await expect(result).resolves.toBe(`proof:${proofId}`);
    expect(value.onPhase).toHaveBeenCalledWith('scan-pending');
    expect(sent).not.toHaveBeenCalled();
    expect(mockRequest).toHaveBeenCalledTimes(2);
  });

  test('stops after eight checks and keeps the uploaded handle', async () => {
    mockRequest.mockReset().mockRejectedValue({ code: 'DOCUMENT_SCAN_PENDING' });
    const result = expect(uploadDeliveryProof({ ...input(), previous: { proofId, uploaded: true } }))
      .rejects.toThrow('scan is taking longer');
    await jest.advanceTimersByTimeAsync(60000);
    await result;
    expect(mockRequest).toHaveBeenCalledTimes(8);
    expect(sent).not.toHaveBeenCalled();
  });

  test('stops pending checks after the screen loses focus or identity changes', async () => {
    mockRequest.mockReset().mockRejectedValue({ code: 'DOCUMENT_SCAN_PENDING' });
    let active = true;
    const result = expect(uploadDeliveryProof({ ...input(), previous: { proofId, uploaded: true }, isCurrent: () => active }))
      .rejects.toThrow('session changed');
    await jest.advanceTimersByTimeAsync(0);
    active = false;
    await jest.advanceTimersByTimeAsync(2000);
    await result;
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  test('never retries a rejected scan or treats it as payment pending', async () => {
    mockRequest.mockReset().mockRejectedValue({ code: 'DOCUMENT_SCAN_REJECTED' });
    await expect(uploadDeliveryProof({ ...input(), previous: { proofId, uploaded: true } }))
      .rejects.toThrow('Retake it');
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });
});
