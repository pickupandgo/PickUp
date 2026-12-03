import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { colors, typography, spacing } from '../../theme';
import Icon from '../atoms/Icon';
import { StatusPill } from '../atoms/StatusPill';
import { useI18n } from '../../i18n';
import type { TripStop } from '../../types/trip';

export interface MultiStopTimelineProps {
  readonly stops: readonly TripStop[];
  readonly currentStopIndex: number;
  readonly compact?: boolean;
  readonly style?: ViewStyle;
  readonly testID?: string;
}

export const MultiStopTimeline: React.FC<MultiStopTimelineProps> = ({
  stops,
  currentStopIndex,
  compact = false,
  style,
  testID,
}) => {
  const { t } = useI18n();
  return (
    <View
      style={[styles.container, style]}
      testID={testID}
      accessibilityRole="list"
    >
      {stops.map((stop, index) => {
        const isCompleted =
          index < currentStopIndex || stop.status === 'completed';
        const isCurrent = index === currentStopIndex;
        const isFuture = index > currentStopIndex;
        const isLast = index === stops.length - 1;
        const dropNumber = stop.sequence ?? index;

        if (compact) {
          const failureLabel =
            stop.engineStatus === 'DELIVERY_FAILED'
              ? t('trip.deliveryFailureStatus')
              : stop.engineStatus === 'UNDELIVERED'
              ? t('trip.undeliveredStatus')
              : stop.engineStatus === 'CANCELLED'
              ? t('common.cancelled')
              : null;
          const complete = isCompleted && !failureLabel;
          const badge =
            failureLabel ??
            (complete
              ? t('trip.completedStatus')
              : isCurrent
              ? t('trip.currentStopStatus')
              : null);
          const pickup = stop.type === 'pickup';
          return (
            <View key={stop.id} style={styles.row}>
              <View style={styles.timelineColumn}>
                <View
                  style={[
                    styles.compactMarker,
                    isCurrent && styles.compactCurrent,
                    complete && styles.compactComplete,
                  ]}
                >
                  {complete ? (
                    <Icon name="check" size={16} color={colors.homeGreen} />
                  ) : pickup ? (
                    <Icon
                      name="place"
                      size={16}
                      color={
                        isCurrent ? colors.onPrimary : colors.onSurfaceVariant
                      }
                    />
                  ) : (
                    <Text
                      style={[
                        styles.markerNumber,
                        isCurrent && styles.markerOnCurrent,
                      ]}
                    >
                      {dropNumber}
                    </Text>
                  )}
                </View>
                {!isLast && <View style={styles.compactConnector} />}
              </View>
              <View
                style={[
                  styles.compactContent,
                  !isLast && styles.compactSpacing,
                ]}
              >
                <View style={styles.compactHeader}>
                  <Text style={styles.compactTitle}>
                    {pickup ? 'Pickup' : `Drop ${dropNumber}`}
                  </Text>
                  {badge && (
                    <StatusPill
                      label={badge}
                      variant={failureLabel ? 'error' : 'success'}
                    />
                  )}
                </View>
                {stop.address ? (
                  <Text style={styles.compactAddress}>{stop.address}</Text>
                ) : null}
              </View>
            </View>
          );
        }

        // Custom label mappings
        let displayLabel = stop.label;
        if (stop.type === 'pickup') displayLabel = 'Pickup';
        else if (stop.type === 'drop') displayLabel = `Drop ${index}`; // Since index 0 is pickup, Drop 1 is index 1

        return (
          <View key={stop.id} style={styles.row}>
            <View style={styles.timelineColumn}>
              {isCompleted && (
                <View style={styles.iconContainerCompleted}>
                  <Icon name="check" style={styles.iconCompleted} />
                </View>
              )}
              {isCurrent && (
                <View style={styles.iconContainerCurrent}>
                  <Icon name="local_shipping" style={styles.iconCurrent} />
                </View>
              )}
              {isFuture && <View style={styles.iconContainerFuture} />}

              {!isLast && (
                <View
                  style={[
                    styles.line,
                    {
                      backgroundColor: isCompleted
                        ? colors.outlineVariant
                        : colors.surfaceContainerHighest,
                    },
                  ]}
                />
              )}
            </View>

            <View
              style={[
                styles.contentColumn,
                !isLast && { paddingBottom: spacing.lg },
              ]}
            >
              {isCurrent ? (
                <>
                  <Text style={styles.currentLabel}>CURRENT STOP</Text>
                  <Text style={styles.currentTitle}>{displayLabel}</Text>
                  <Text style={styles.currentAddress}>{stop.address}</Text>
                </>
              ) : (
                <>
                  <Text
                    style={[
                      styles.standardTitle,
                      isFuture && { color: colors.onSurfaceVariant },
                    ]}
                  >
                    {displayLabel}
                  </Text>
                  {stop.address && (
                    <Text style={styles.futureAddress}>{stop.address}</Text>
                  )}
                </>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: spacing.xs,
  },
  row: {
    flexDirection: 'row',
  },
  compactMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactCurrent: { backgroundColor: colors.primary },
  compactComplete: { backgroundColor: colors.homeMint },
  markerNumber: { ...typography.labelSm, color: colors.onSurfaceVariant },
  markerOnCurrent: { color: colors.onPrimary },
  compactConnector: {
    flex: 1,
    width: 1,
    marginVertical: 4,
    backgroundColor: colors.homeBorder,
  },
  compactContent: { flex: 1, paddingLeft: 12, gap: 4 },
  compactSpacing: { paddingBottom: 14 },
  compactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  compactTitle: {
    ...typography.bodyLg,
    fontWeight: '600',
    color: colors.primary,
  },
  compactAddress: { ...typography.bodyMd, color: colors.onSurfaceVariant },
  timelineColumn: {
    width: 32,
    alignItems: 'center',
  },
  contentColumn: {
    flex: 1,
    paddingLeft: spacing.md,
    justifyContent: 'flex-start',
    paddingTop: 2,
  },

  // Icons
  iconContainerCompleted: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  iconCompleted: {
    fontSize: 14,
    color: colors.outline,
  },

  iconContainerCurrent: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#d9dce1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCurrent: {
    fontSize: 18,
    color: '#000000',
  },

  iconContainerFuture: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surface,
  },

  line: {
    width: 1,
    flex: 1,
    marginVertical: 4,
  },

  // Text
  currentLabel: {
    ...typography.labelSm,
    color: colors.onSurface,
    fontWeight: '700',
  },
  currentTitle: {
    ...typography.headlineSm,
    color: colors.onSurface,
    fontWeight: '600',
    marginTop: 2,
  },
  currentAddress: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
    marginTop: 4,
  },
  standardTitle: {
    ...typography.bodyLg,
    color: colors.outline, // For completed
  },
  futureAddress: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
});

export default MultiStopTimeline;
