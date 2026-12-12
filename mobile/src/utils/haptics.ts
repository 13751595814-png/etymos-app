import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

let hapticsEnabledGlobal = true;

export function setHapticsEnabled(enabled: boolean) {
  hapticsEnabledGlobal = enabled;
}

export function triggerLight() {
  if (!hapticsEnabledGlobal || Platform.OS === 'web') return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function triggerMedium() {
  if (!hapticsEnabledGlobal || Platform.OS === 'web') return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

export function triggerSelection() {
  if (!hapticsEnabledGlobal || Platform.OS === 'web') return;
  Haptics.selectionAsync().catch(() => {});
}

export function triggerSuccess() {
  if (!hapticsEnabledGlobal || Platform.OS === 'web') return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

export function triggerError() {
  if (!hapticsEnabledGlobal || Platform.OS === 'web') return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
}
