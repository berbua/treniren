// Reminder texts in the current language (messages.reminders.*). Reminders store a key and their numbers, so the
// Messages panel shows them in whatever language is picked now, not the one they were created in.
import type { NotificationI18n, NotificationMessage, ReminderKey } from './notification-service';

type Translate = (key: string, params?: Record<string, string | number>) => string;
type TranslatePlural = (key: string, count: number, params?: Record<string, string | number>) => string;

export interface NotificationText {
  title: string;
  message: string;
  actionText?: string;
}

// Reminders saved before they carried a key: recognised by their English title, numbers read from the text
const LEGACY_TITLES: Record<string, ReminderKey> = {
  'Mental Practice Reminder': 'mental',
  'Falls Tracking Reminder': 'falls',
  'Workout Reminder': 'inactivity',
  'Test Reminder': 'test',
  'Cycle Overdue': 'overdue',
  'Cycle Update': 'cycleUpdate',
};

function legacyI18n(message: NotificationMessage): NotificationI18n | null {
  const key = LEGACY_TITLES[message.title];
  if (!key) return null;
  const numbers = (message.message.match(/\d+/g) ?? []).map(Number);
  if (key === 'cycleUpdate') return { key };
  if (numbers.length === 0) return null;
  if (key === 'overdue') {
    if (numbers.length < 2) return null;
    return { key, params: { days: numbers[0], cycleDay: numbers[1] } };
  }
  return { key, params: { days: numbers[0] } };
}

export function localizeNotification(
  message: NotificationMessage,
  t: Translate,
  tPlural: TranslatePlural,
  language: string,
): NotificationText {
  const original = { title: message.title, message: message.message, actionText: message.actionButton?.text };
  const i18n = message.i18n ?? legacyI18n(message);
  if (!i18n) return original;

  const base = `messages.reminders.${i18n.key}`;
  const params: Record<string, string | number> = {};
  if (i18n.params?.days !== undefined) params.days = tPlural('messages.reminders.days', i18n.params.days);
  if (i18n.params?.cycleDay !== undefined) params.cycleDay = i18n.params.cycleDay;
  if (i18n.params?.phase) params.phase = t(`cycle.phases.${i18n.params.phase}`);
  if (i18n.params?.date) {
    const [year, month, day] = i18n.params.date.split('-').map(Number);
    params.date = new Date(year, month - 1, day).toLocaleDateString(language === 'pl' ? 'pl-PL' : 'en-GB', {
      weekday: 'short', day: 'numeric', month: 'short',
    });
  }

  // A missing key comes back as the key itself: keep the stored English text then
  const translate = (suffix: string, fallback: string | undefined) => {
    const key = `${base}.${suffix}`;
    const text = t(key, params);
    return text === key ? fallback : text;
  };

  return {
    title: translate('title', original.title) ?? original.title,
    message: translate('message', original.message) ?? original.message,
    actionText: message.actionButton ? translate('action', original.actionText) : undefined,
  };
}
