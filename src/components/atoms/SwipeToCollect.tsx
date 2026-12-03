import React, { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { colors, typography } from '../../theme';
import Icon from './Icon';

const THUMB_HEIGHT = 38;
const THUMB_WIDTH = 48;
const TRACK_INSET = 4;

export function SwipeToCollect({
  label,
  actionLabel,
  disabled,
  onCollect,
}: {
  label: string;
  actionLabel: string;
  disabled: boolean;
  onCollect: () => void;
}) {
  const [width, setWidth] = useState(0);
  const offset = useRef(new Animated.Value(0)).current;
  const travel = Math.max(0, width - THUMB_WIDTH - 2 * TRACK_INSET);
  const pan = useMemo(() => {
    const reset = () => {
      Animated.timing(offset, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }).start();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        !disabled && travel > 0 && dx > 8 && dx > Math.abs(dy),
      onPanResponderMove: (_, { dx }) =>
        offset.setValue(Math.min(travel, Math.max(dx, 0))),
      onPanResponderRelease: (_, { dx }) => {
        reset();
        if (!disabled && travel > 0 && dx >= travel * 0.9) onCollect();
      },
      onPanResponderTerminate: reset,
    });
  }, [disabled, offset, onCollect, travel]);

  return (
    <View
      {...pan.panHandlers}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      style={[styles.track, disabled && styles.disabled]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={actionLabel}
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'activate', label: actionLabel }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (!disabled && nativeEvent.actionName === 'activate') onCollect();
      }}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.hint} pointerEvents="none">
        <Icon name="keyboard_double_arrow_right" size={19} color="#74AE92" />
      </View>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.thumb,
          {
            transform: [
              { translateX: offset },
              { translateY: -THUMB_HEIGHT / 2 },
            ],
          },
        ]}
      >
        <Icon name="arrow_forward" size={21} color={colors.onPrimary} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    minHeight: THUMB_HEIGHT + 2 * TRACK_INSET,
    borderRadius: 18,
    backgroundColor: colors.homeMint,
    paddingHorizontal: THUMB_WIDTH + 2 * TRACK_INSET,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  disabled: { opacity: 0.55 },
  label: { ...typography.bodyMd, color: '#245844', textAlign: 'center' },
  hint: { position: 'absolute', right: 12 },
  thumb: {
    position: 'absolute',
    top: '50%',
    left: TRACK_INSET,
    height: THUMB_HEIGHT,
    width: THUMB_WIDTH,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.homeGreen,
  },
});
