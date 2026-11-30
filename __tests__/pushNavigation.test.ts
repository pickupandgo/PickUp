const mockNavigate = jest.fn();
let mockReady = false;
const mockOwnsPush = jest.fn();
jest.mock('@react-navigation/native', () => ({ createNavigationContainerRef: () => ({ isReady: () => true, navigate: (...args: unknown[]) => mockNavigate(...args) }) }));
jest.mock('../src/services/pushRegistration', () => ({ pushSessionReady: () => mockReady, ownsPush: (data: unknown) => mockOwnsPush(data) }));
import { queuePushOpen, flushPendingPush, clearPendingPush } from '../src/services/pushNavigation';
beforeEach(() => { clearPendingPush(); mockNavigate.mockClear(); mockReady = false; mockOwnsPush.mockReset().mockResolvedValue(true); });
it('holds a cold-start tap until the account is ready and opens its exact chat', async () => {
 const bookingId = '00000000-0000-4000-8000-000000000001';
 queuePushOpen({ messageId: 'chat-one', data: { notificationType: 'NEW_CHAT_MESSAGE', bookingId } });
 expect(mockNavigate).not.toHaveBeenCalled();
 mockReady = true; await flushPendingPush();
 expect(mockNavigate).toHaveBeenCalledWith('ActiveTripStack', { screen: 'ActiveTripChatScreen', params: { bookingId } });
 queuePushOpen({ messageId: 'chat-one', data: { notificationType: 'NEW_CHAT_MESSAGE', bookingId } });
 await Promise.resolve();
 expect(mockNavigate).toHaveBeenCalledTimes(1);
});
it('drops a foreign-account tap', async () => {
 mockOwnsPush.mockResolvedValue(false);
 queuePushOpen({ messageId: 'foreign', data: { bookingId: 'anything' } });
 mockReady = true; await flushPendingPush();
 expect(mockNavigate).not.toHaveBeenCalled();
});
it('opens the inbox when no valid booking reference is supplied', async () => {
 queuePushOpen({ messageId: 'general', data: { bookingId: 'not-a-booking-uuid' } });
 mockReady = true; await flushPendingPush();
 expect(mockNavigate).toHaveBeenCalledWith('NotificationCenterScreen');
});
it('opens the newer tap immediately if it arrives during an ownership check', async () => {
 const bookingId = '00000000-0000-4000-8000-000000000002';
 let finishCheck!: (owns: boolean) => void;
 mockOwnsPush.mockImplementationOnce(() => new Promise<boolean>(resolve => { finishCheck = resolve; }));
 queuePushOpen({ messageId: 'slow-tap', data: { bookingId: 'stale-booking' } });
 mockReady = true;
 const opening = flushPendingPush();
 queuePushOpen({ messageId: 'newer-tap', data: { notificationType: 'TRIP_COMPLETED', bookingId } });
 finishCheck(true);
 await opening;
 expect(mockNavigate).toHaveBeenCalledTimes(1);
 expect(mockNavigate).toHaveBeenCalledWith('BookingStack', { screen: 'DigitalReceiptScreen', params: { paymentBookingId: bookingId } });
});
it('deduplicates the same inbox notification across two provider IDs', async () => {
 queuePushOpen({ messageId: 'provider-delivery-1', data: { notificationId: 'inbox-item-1' } });
 mockReady = true;
 await flushPendingPush();
 mockReady = false;
 queuePushOpen({ messageId: 'provider-delivery-2', data: { notificationId: 'inbox-item-1' } });
 mockReady = true;
 await flushPendingPush();
 expect(mockNavigate).toHaveBeenCalledTimes(1);
});
