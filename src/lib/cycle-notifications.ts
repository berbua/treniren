// Cycle notification logic for menstrual cycle reminders
import { CycleSettings, calculateCycleInfo, getPhaseDisplayName } from './cycle-utils';
import { DAY_MS, dayNumberToDateString, dayNumberToLocalDate, localDayNumber, toLocalDateString } from './date-utils';
import { notificationService, NotificationMessage, NotificationSettings } from './notification-service';

export interface CycleNotificationCheck {
  shouldRemindBeforePeriod: boolean;
  shouldRemindOverdue: boolean;
  daysUntilPeriod: number;
  daysOverdue: number;
  nextPeriodDate: Date;
}

/**
 * Check if cycle notifications should be sent based on current cycle state
 */
export function checkCycleNotifications(cycleSettings: CycleSettings): CycleNotificationCheck {
  // Expected start of the period after the last logged one. Calendar day numbers, so DST can't skew the
  // count; lastPeriodDate is rounded to the nearest midnight like in calculateCycleInfo.
  const lastPeriodDay = Math.round(new Date(cycleSettings.lastPeriodDate).getTime() / DAY_MS);
  const expectedPeriodDay = lastPeriodDay + cycleSettings.cycleLength;
  const nextPeriodDate = dayNumberToLocalDate(expectedPeriodDay);
  
  // Calculate days until the expected period (negative once it's late and no new period was logged)
  const daysUntilPeriod = expectedPeriodDay - localDayNumber();
  
  // Calculate days overdue (if current cycle is longer than expected)
  const daysOverdue = Math.max(0, daysUntilPeriod * -1);
  
  // Check if we should remind 1 day before period
  const shouldRemindBeforePeriod = daysUntilPeriod === 1;
  
  // Check if we should remind about overdue period (cycle longer than 32 days)
  const shouldRemindOverdue = daysOverdue > 0 && cycleSettings.cycleLength + daysOverdue > 32;
  
  return {
    shouldRemindBeforePeriod,
    shouldRemindOverdue,
    daysUntilPeriod,
    daysOverdue,
    nextPeriodDate
  };
}

/**
 * Create cycle reminder notification
 */
export function createCycleReminderNotification(
  cycleSettings: CycleSettings,
  check: CycleNotificationCheck
): Omit<NotificationMessage, 'id' | 'timestamp' | 'read'> {
  if (check.shouldRemindBeforePeriod) {
    return {
      type: 'cycle_reminder',
      i18n: { key: 'period', params: { date: dayNumberToDateString(localDayNumber(check.nextPeriodDate)) } },
      title: 'Period Reminder',
      message: `Your period is expected tomorrow (${formatDate(check.nextPeriodDate)}). Time to prepare for the menstrual phase!`,
      priority: 'medium',
      actionButton: {
        text: 'Mark Period Started',
        action: 'mark_period_started',
        // Calendar day (YYYY-MM-DD) of the expected period
        data: { date: dayNumberToDateString(localDayNumber(check.nextPeriodDate)) }
      }
    };
  }
  
  if (check.shouldRemindOverdue) {
    return {
      type: 'cycle_overdue',
      i18n: { key: 'overdue', params: { days: check.daysOverdue, cycleDay: cycleSettings.cycleLength + check.daysOverdue } },
      title: 'Cycle Overdue',
      message: `Your period is ${check.daysOverdue} day${check.daysOverdue > 1 ? 's' : ''} overdue (cycle day ${cycleSettings.cycleLength + check.daysOverdue}). Your period should have started by now.`,
      priority: 'high',
      actionButton: {
        text: 'Update Period Date',
        action: 'update_period_date',
        data: { 
          suggestedDate: toLocalDateString(),
          originalCycleLength: cycleSettings.cycleLength,
          currentCycleLength: cycleSettings.cycleLength + check.daysOverdue
        }
      }
    };
  }
  
  // This shouldn't happen, but return a default notification
  return {
    type: 'cycle_reminder',
    i18n: { key: 'cycleUpdate' },
    title: 'Cycle Update',
    message: 'Your cycle is progressing normally.',
    priority: 'low'
  };
}

/**
 * Process cycle notifications and send them if needed
 */
export function processCycleNotifications(cycleSettings: CycleSettings, settings?: NotificationSettings): NotificationMessage[] {
  const check = checkCycleNotifications(cycleSettings);
  const notifications: NotificationMessage[] = [];
  
  // Get notification settings
  const notificationSettings = settings || notificationService.getSettings();
  
  // Check if we should send before period reminder
  if (check.shouldRemindBeforePeriod && notificationSettings.cycleRemindersEnabled) {
    if (notificationService.claimDailyReminder('cycle_reminder')) {
      const notification = createCycleReminderNotification(cycleSettings, check);
      const sentNotification = notificationService.addMessage(notification);
      notifications.push(sentNotification);
    }
  }
  
  // Injury-phase reminder (turned on in Stats): the day before the phase with the most logged injuries starts
  const injuryPhase = notificationSettings.injuryPhaseNotificationPhase;
  if (notificationSettings.injuryPhaseNotificationEnabled && injuryPhase) {
    const target = getPhaseDisplayName(injuryPhase);
    const today = calculateCycleInfo(cycleSettings).phase;
    const tomorrow = calculateCycleInfo(cycleSettings, dayNumberToLocalDate(localDayNumber() + 1)).phase;
    if (today !== target && tomorrow === target && notificationService.claimDailyReminder('injury_phase_reminder')) {
      notifications.push(notificationService.addMessage({
        type: 'cycle_reminder',
        i18n: { key: 'injuryPhase', params: { phase: injuryPhase } },
        title: 'Injury-Prone Phase Tomorrow',
        message: `Your ${injuryPhase} phase starts tomorrow. You've logged the most injuries in this phase: warm up well and listen to your body.`,
        priority: 'medium',
      }));
    }
  }

  // Check if we should send overdue reminder (only if late period notifications are enabled)
  if (check.shouldRemindOverdue && notificationSettings.latePeriodNotificationsEnabled) {
    if (notificationService.claimDailyReminder('cycle_overdue')) {
      const notification = createCycleReminderNotification(cycleSettings, check);
      const sentNotification = notificationService.addMessage(notification);
      notifications.push(sentNotification);
    }
  }
  
  return notifications;
}

/**
 * Format date for display
 */
function formatDate(date: Date): string {
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  
  return `${weekdays[date.getDay()]}, ${months[date.getMonth()]} ${date.getDate()}`;
}

/**
 * Check if cycle notifications should be processed (daily check)
 */
export function shouldProcessCycleNotifications(cycleSettings: CycleSettings): boolean {
  if (!cycleSettings) return false;
  
  const check = checkCycleNotifications(cycleSettings);
  return check.shouldRemindBeforePeriod || check.shouldRemindOverdue;
}

/**
 * Schedule daily cycle notification check
 */
export function scheduleDailyCycleCheck(cycleSettings: CycleSettings | null): () => void {
  if (!cycleSettings) {
    return () => {}; // Return empty cleanup function
  }
  
  // Check immediately
  processCycleNotifications(cycleSettings);
  
  // Set up interval to check daily at 9 AM
  const checkInterval = setInterval(() => {
    const now = new Date();
    if (now.getHours() === 9 && now.getMinutes() < 5) {
      processCycleNotifications(cycleSettings);
    }
  }, 5 * 60 * 1000); // Check every 5 minutes
  
  // Return cleanup function
  return () => clearInterval(checkInterval);
}
