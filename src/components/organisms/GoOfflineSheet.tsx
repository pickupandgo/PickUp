import React from 'react';
import type { ViewStyle } from 'react-native';
import { AvailabilitySheet } from './AvailabilitySheet';

export interface GoOfflineSheetProps {
  readonly onGoOffline: () => void;
  readonly onStayLive: () => void;
  readonly activeTrip?: boolean;
  readonly style?: ViewStyle;
  readonly testID?: string;
}

export const GoOfflineSheet: React.FC<GoOfflineSheetProps> = ({ onGoOffline, onStayLive, activeTrip, style, testID }) => (
  <AvailabilitySheet online={false} activeTrip={activeTrip} onConfirm={onGoOffline} onDismiss={onStayLive} style={style} testID={testID} />
);

export default GoOfflineSheet;
