import React from 'react';
import { View, StyleSheet } from 'react-native';
import { IconButton } from '../components/atoms/IconButton';
import { spacing, shadows, borderRadius, colors } from '../theme';

export interface MapControlsProps {
  onRecenter?: () => void;
  onOverview?: () => void;
  overviewIcon?: string;
  recenterLabel?: string;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  style?: object;
}

export const MapControls: React.FC<MapControlsProps> = ({
  onRecenter,
  onOverview,
  overviewIcon = 'route',
  recenterLabel = 'Recenter map',
  onZoomIn,
  onZoomOut,
  style,
}) => {
  return (
    <View
      style={[
        styles.container,
        (onZoomIn || onZoomOut) && styles.zoomLayout,
        style,
      ]}
      pointerEvents="box-none"
    >
      <View
        style={[
          styles.locationGroup,
          (onZoomIn || onZoomOut) && styles.locationRow,
        ]}
        pointerEvents="box-none"
      >
        {onOverview ? (
          <View style={styles.buttonWrapper}>
            <IconButton
              iconName={overviewIcon}
              size={24}
              color={colors.onSurface}
              onPress={onOverview}
              accessibilityLabel="Show full route"
            />
          </View>
        ) : null}
        {onRecenter && (
          <View style={styles.buttonWrapper}>
            <IconButton
              iconName="my_location"
              size={24}
              color={colors.onSurface}
              onPress={onRecenter}
              accessibilityLabel={recenterLabel}
            />
          </View>
        )}
      </View>

      {(onZoomIn || onZoomOut) && (
        <View style={styles.zoomGroup}>
          {onZoomIn && (
            <IconButton
              iconName="add"
              size={20}
              onPress={onZoomIn}
              accessibilityLabel="Zoom in"
            />
          )}
          {onZoomIn && onZoomOut && <View style={styles.divider} />}
          {onZoomOut && (
            <IconButton
              iconName="remove"
              size={20}
              onPress={onZoomOut}
              accessibilityLabel="Zoom out"
            />
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    right: spacing.containerPadding,
    bottom: spacing.containerPadding,
    alignItems: 'center',
    gap: spacing.xs,
  },
  zoomLayout: { alignItems: 'flex-end' },
  locationGroup: { gap: spacing.xs },
  locationRow: { flexDirection: 'row' },
  buttonWrapper: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.full,
    ...shadows.md,
  },
  zoomGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    ...shadows.md,
    overflow: 'hidden',
  },
  divider: {
    width: 1,
    height: 20,
    backgroundColor: colors.outlineVariant,
  },
});
