import { Platform } from 'react-native';
import { LocationService } from '../../location/LocationService';
import { NativeLocationModule } from '../../location/NativeLocationModule';
import { env } from '../../config/env';

/** The platform bridge owns GPS and authenticated HTTP while JavaScript is suspended. */
export class TrackingAdapter {
  static loadOnline = () => NativeLocationModule.getOnlinePreference();
  static saveOnline = async (online: boolean) => { await NativeLocationModule.setOnlinePreference(online); };
  static async configure(enabled: boolean, tripId: string | null): Promise<void> {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
      if (enabled) throw new Error('Background location publishing is not supported on this platform.');
      return;
    }
    if (Platform.OS === 'ios') {
      await LocationService.setPublishing(enabled, tripId, env.API_BASE_URL);
      return;
    }
    await LocationService.setPublishing(enabled, tripId);
  }
}
