import { Platform } from 'react-native';
import * as Speech from 'expo-speech';

export function speakEnglish(text: string, rate = 0.92, onDone?: () => void) {
  if (!text) return;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = rate;
      if (onDone) utter.onend = onDone;
      window.speechSynthesis.speak(utter);
      return;
    } catch {
      onDone?.();
      return;
    }
  }
  Speech.stop();
  Speech.speak(text, {
    language: 'en-US',
    rate,
    onDone,
    onError: onDone,
  });
}

export function speakChinese(text: string, rate = 1.0, onDone?: () => void) {
  if (!text) return;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = rate;
      if (onDone) utter.onend = onDone;
      window.speechSynthesis.speak(utter);
      return;
    } catch {
      onDone?.();
      return;
    }
  }
  Speech.stop();
  Speech.speak(text, {
    language: 'zh-CN',
    rate,
    onDone,
    onError: onDone,
  });
}

export function stopSpeaking() {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
    return;
  }
  Speech.stop();
}
