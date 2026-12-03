import React, {
  useState,
  useCallback,
  useRef,
  useMemo,
  useEffect,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
  FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography, spacing, borderRadius } from '../../theme';
import { chatLabels } from '../../data/mockData';
import Icon from '../../components/atoms/Icon';
import { AppHeader } from '../../components/molecules/AppHeader';
import { ChatBubble } from '../../components/molecules/ChatBubble';
import type { ChatMessage } from '../../types/chat';
import type { ChatRouteParams } from '../../types/navigation';
import { useActiveTrip } from '../../hooks/useActiveTrip';
import { useChat } from '../../hooks/useChat';
import {
  chatUuid,
  type ChatConversation,
} from '../../services/chat/ChatService';

/**
 * ActiveTripChatScreen
 * Customer conversation for the authenticated driver's confirmed assignment.
 */
export interface ActiveTripChatScreenProps {
  readonly navigation: { goBack(): void };
  readonly route: { params: ChatRouteParams };
  readonly testID?: string;
}

export const ActiveTripChatScreen: React.FC<ActiveTripChatScreenProps> = ({
  navigation,
  route,
  testID,
}) => {
  const trip = useActiveTrip(route.params.tripId);
  const paymentTripId =
    route.params.paymentTripId ??
    (trip?.id === route.params.tripId ? trip?.paymentTripId : undefined);
  const conversation = useMemo<ChatConversation | undefined>(() => {
    if (route.params.bookingId && chatUuid.test(route.params.bookingId))
      return { kind: 'BOOKING', id: route.params.bookingId };
    if (paymentTripId && chatUuid.test(paymentTripId))
      return { kind: 'TRIP', id: paymentTripId };
    return undefined;
  }, [route.params.bookingId, paymentTripId]);
  const matchesTrip =
    trip &&
    ((route.params.tripId && trip.id === route.params.tripId) ||
      (paymentTripId && trip.paymentTripId === paymentTripId));
  const ended =
    !!matchesTrip &&
    [trip?.status, trip?.engineStatus].some(value =>
      ['COMPLETED', 'CANCELLED'].includes(String(value).toUpperCase()),
    );
  const {
    messages,
    isLoading,
    error,
    closed,
    ready,
    sendMessage,
    retryMessage,
    fetchMessages,
  } = useChat(conversation, ended);
  const [inputText, setInputText] = useState('');
  const canSend = ready && inputText.trim().length > 0;
  const flatListRef = useRef<FlatList>(null);
  useEffect(() => {
    setInputText('');
  }, [conversation?.kind, conversation?.id, closed]);

  const handleSend = useCallback(() => {
    if (!ready || !inputText.trim()) return;
    const text = inputText;
    setInputText('');
    sendMessage(text).catch(() => undefined);
  }, [inputText, ready, sendMessage]);

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    return (
      <View>
        <ChatBubble
          text={item.text ?? ''}
          timestamp={
            Number.isFinite(Date.parse(item.timestamp))
              ? new Date(item.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : ''
          }
          sender={item.sender === 'driver' ? 'driver' : 'other'}
          status={item.status === 'error' ? 'failed' : item.status}
        />
        {item.status === 'error' && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry message"
            accessibilityState={{ disabled: !ready }}
            disabled={!ready}
            onPress={() => {
              retryMessage(item).catch(() => undefined);
            }}
            style={styles.messageRetry}
          >
            <Icon
              name="refresh"
              size={16}
              color={ready ? colors.error : colors.outline}
            />
            <Text style={[styles.retryLabel, !ready && styles.disabledLabel]}>
              Retry message
            </Text>
          </Pressable>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} testID={testID}>
      <AppHeader
        title="Customer chat"
        onBackPress={() => navigation.goBack()}
        titleAlign="left"
        showBackButton
        style={styles.header}
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={item => item.id}
          renderItem={renderMessage}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.messageList}
          ListHeaderComponent={
            isLoading ? (
              <ActivityIndicator
                style={styles.listLoading}
                accessibilityLabel="Loading chat"
              />
            ) : ready ? (
              <View style={styles.tripNotice}>
                <Icon
                  name="lock_outline"
                  size={15}
                  color={colors.onSurfaceMuted}
                />
                <Text style={styles.supportingText}>
                  Chat is available only during this trip.
                </Text>
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            isLoading ? undefined : (
              <View style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <Icon
                    name={closed ? 'lock_outline' : 'chat_bubble_outline'}
                    size={23}
                    color={colors.success}
                  />
                </View>
                <Text style={styles.emptyText}>
                  {closed
                    ? 'This trip has ended. Chat is closed.'
                    : !conversation
                    ? 'Chat opens after assignment is confirmed.'
                    : ready
                    ? 'No messages yet'
                    : 'Waiting for chat access…'}
                </Text>
              </View>
            )
          }
          onContentSizeChange={() =>
            flatListRef.current?.scrollToEnd({ animated: true })
          }
        />

        {error ? (
          <View style={styles.errorNotice}>
            <Icon name="error_outline" size={18} color={colors.error} />
            <Text accessibilityRole="alert" style={styles.errorMessage}>
              {error}
            </Text>
            {!closed && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Refresh chat"
                onPress={fetchMessages}
                style={styles.retryAction}
              >
                <Text style={styles.retryLabel}>Retry</Text>
              </Pressable>
            )}
          </View>
        ) : null}
        <View style={styles.inputBar}>
          <TextInput
            style={styles.textInput}
            placeholder={chatLabels.inputPlaceholder}
            accessibilityLabel="Message"
            placeholderTextColor={colors.outline}
            value={inputText}
            editable={ready}
            maxLength={2000}
            onChangeText={setInputText}
            onSubmitEditing={handleSend}
            returnKeyType="send"
          />
          <Pressable
            style={({ pressed }) => [
              styles.sendButton,
              !canSend && styles.sendButtonDisabled,
              pressed && canSend && styles.sendButtonPressed,
            ]}
            onPress={handleSend}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel={chatLabels.sendLabel}
            accessibilityState={{ disabled: !canSend }}
          >
            <Icon
              name="send"
              size={21}
              color={canSend ? colors.onPrimary : colors.onSurfaceMuted}
            />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
  },
  header: {
    backgroundColor: colors.surfaceContainerLowest,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.outlineSubtle,
  },
  container: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  messageList: {
    paddingHorizontal: spacing.containerPadding,
    paddingVertical: spacing.gutter,
    gap: spacing.xs,
  },
  listLoading: {
    marginVertical: spacing.xs,
  },
  tripNotice: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.unit,
    maxWidth: '100%',
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.gutter,
    paddingVertical: 6,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surfaceContainerLow,
  },
  supportingText: {
    ...typography.labelSm,
    color: colors.onSurfaceMuted,
    flexShrink: 1,
  },
  empty: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xl,
  },
  emptyIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.homeMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    ...typography.bodyMd,
    color: colors.onSurfaceMuted,
    textAlign: 'center',
  },
  errorNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginHorizontal: spacing.containerPadding,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.gutter,
    paddingVertical: spacing.unit,
    minHeight: 44,
    borderRadius: borderRadius.md,
    backgroundColor: colors.historyCancelledSurface,
  },
  errorMessage: {
    ...typography.bodyMd,
    color: colors.onErrorContainer,
    flex: 1,
  },
  retryLabel: {
    ...typography.labelSm,
    color: colors.error,
  },
  disabledLabel: {
    color: colors.outline,
  },
  retryAction: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  messageRetry: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: spacing.unit,
    paddingHorizontal: spacing.xs,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.containerPadding,
    paddingVertical: spacing.gutter,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.outlineSubtle,
    backgroundColor: colors.surfaceContainerLowest,
  },
  textInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineSubtle,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.containerPadding,
    paddingVertical: spacing.xs,
    ...typography.bodyMd,
    color: colors.onSurface,
  },
  sendButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#087748',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: colors.surfaceContainerLow,
  },
  sendButtonPressed: {
    opacity: 0.82,
  },
});

export default ActiveTripChatScreen;
