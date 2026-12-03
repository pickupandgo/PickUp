import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import Icon from '../atoms/Icon';
import { colors, typography, spacing, borderRadius } from '../../theme';

export type BubbleSender = 'driver' | 'other';

const statusIcons = {
  sending: 'schedule',
  sent: 'done',
  delivered: 'done_all',
  read: 'done_all',
  failed: 'error_outline',
} as const;

export interface ChatBubbleProps {
  readonly text: string;
  readonly timestamp: string;
  readonly sender: BubbleSender;
  readonly status?: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
  readonly style?: ViewStyle;
  readonly testID?: string;
}

export const ChatBubble: React.FC<ChatBubbleProps> = ({
  text,
  timestamp,
  sender,
  status,
  style,
  testID,
}) => {
  const isDriver = sender === 'driver';

  return (
    <View
      style={[
        styles.container,
        isDriver ? styles.driverAlign : styles.otherAlign,
        style,
      ]}
      testID={testID}
      accessibilityRole="text"
      accessibilityLabel={[
        `${isDriver ? 'You' : 'Customer'}: ${text}`,
        timestamp,
        isDriver ? status : undefined,
      ]
        .filter(Boolean)
        .join(', ')}
    >
      <View
        style={[
          styles.bubble,
          isDriver ? styles.driverBubble : styles.otherBubble,
        ]}
      >
        <Text
          style={[styles.text, isDriver ? styles.driverText : styles.otherText]}
        >
          {text}
        </Text>
        {(timestamp || (isDriver && status)) && (
          <View style={styles.meta}>
            {timestamp ? (
              <Text style={styles.timestamp}>{timestamp}</Text>
            ) : null}
            {isDriver && status ? (
              <Icon
                name={statusIcons[status]}
                size={14}
                color={
                  status === 'failed' ? colors.error : colors.onSurfaceMuted
                }
              />
            ) : null}
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  driverAlign: {
    alignItems: 'flex-end',
  },
  otherAlign: {
    alignItems: 'flex-start',
  },
  bubble: {
    maxWidth: '80%',
    paddingHorizontal: spacing.gutter,
    paddingVertical: spacing.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: borderRadius.lg,
    gap: spacing.unit,
  },
  driverBubble: {
    backgroundColor: colors.homeMint,
    borderColor: colors.homeTree,
    borderBottomRightRadius: 4,
  },
  otherBubble: {
    backgroundColor: colors.surfaceContainerLowest,
    borderColor: colors.outlineSubtle,
    borderBottomLeftRadius: 4,
  },
  text: {
    ...typography.bodyMd,
  },
  driverText: {
    color: colors.primary,
  },
  otherText: {
    color: colors.onSurface,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.unit,
  },
  timestamp: {
    ...typography.labelSm,
    fontSize: 11,
    color: colors.onSurfaceMuted,
  },
});

export default ChatBubble;
