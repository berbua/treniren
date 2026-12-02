'use client';

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { notificationService, NotificationMessage, NotificationSettings } from '@/lib/notification-service';
import { processCycleNotifications, scheduleDailyCycleCheck } from '@/lib/cycle-notifications';
import { processActivityNotifications, scheduleDailyActivityCheck } from '@/lib/activity-notifications';
import { processWorkoutInactivityNotifications, scheduleDailyWorkoutInactivityCheck } from '@/lib/workout-inactivity-notifications';
import { processTestReminderNotifications, scheduleDailyTestReminderCheck } from '@/lib/test-reminder-notifications';
import { useSession } from 'next-auth/react';
import { useCycle } from './CycleContext';
import { useLanguage } from './LanguageContext';
import { localizeNotification } from '@/lib/notification-text';
import { loadProfilePreferences, saveProfilePreferences } from '@/lib/user-profile-client';

interface NotificationContextType {
  messages: NotificationMessage[];
  unreadCount: number;
  settings: NotificationSettings;
  isMessagesPanelOpen: boolean;
  setIsMessagesPanelOpen: (open: boolean) => void;
  updateSettings: (settings: NotificationSettings) => void;
  addMessage: (message: Omit<NotificationMessage, 'id' | 'timestamp' | 'read'>) => NotificationMessage;
  markAsRead: (messageId: string) => void;
  markAllAsRead: () => void;
  removeMessage: (messageId: string) => void;
  clearAllMessages: () => void;
  requestNotificationPermission: () => Promise<boolean>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

// What goes to the profile: everything but push on/off, which needs each device's own permission
const syncedSettings = ({ pushNotificationsEnabled, ...rest }: NotificationSettings) => {
  void pushNotificationsEnabled;
  return rest;
};

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { cycleSettings, isCycleTrackingEnabled } = useCycle();
  // The workout / test APIs need a session; logged out they only return 401
  const isAuthenticated = useSession().status === 'authenticated';
  const [messages, setMessages] = useState<NotificationMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [settings, setSettings] = useState<NotificationSettings>(notificationService.getDefaultSettings());
  const [isMessagesPanelOpen, setIsMessagesPanelOpen] = useState(false);
  const { t, tPlural, language } = useLanguage();

  // Push a new reminder through the server, in the current language. Through a ref, so a language change doesn't
  // re-run the reminder checks below.
  const localizeRef = useRef((notification: NotificationMessage) => localizeNotification(notification, t, tPlural, language));
  localizeRef.current = (notification: NotificationMessage) => localizeNotification(notification, t, tPlural, language);
  const sendPush = (notification: NotificationMessage) => {
    const text = localizeRef.current(notification);
    fetch('/api/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        title: text.title,
        message: text.message,
        icon: '/icon-192.svg',
        badge: '/icon-192.svg',
        tag: notification.id,
        data: {
          notificationId: notification.id,
          type: notification.type,
          action: notification.actionButton?.action,
          actionData: notification.actionButton?.data
        }
      })
    }).catch(error => {
      console.error('Failed to send push notification:', error);
    });
  };

  // Load initial data
  useEffect(() => {
    setMessages(notificationService.getMessages());
    setUnreadCount(notificationService.getUnreadCount());
    setSettings(notificationService.getSettings());
  }, []);

  // Reminder switches follow the user across devices (profile.notificationSettings). Push on/off stays per device.
  // A profile without them yet takes this device's saved switches.
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    loadProfilePreferences().then(profile => {
      if (cancelled || !profile) return;
      const local = notificationService.getSettings();
      if (profile.notificationSettings && typeof profile.notificationSettings === 'object') {
        const merged: NotificationSettings = {
          ...notificationService.getDefaultSettings(),
          ...(profile.notificationSettings as Partial<NotificationSettings>),
          pushNotificationsEnabled: local.pushNotificationsEnabled,
        };
        notificationService.saveSettings(merged);
        setSettings(merged);
      } else if (notificationService.hasSavedSettings()) {
        saveProfilePreferences({ notificationSettings: syncedSettings(local) });
      }
    });
    return () => { cancelled = true; };
  }, [isAuthenticated]);

  // The inactivity-days field saves on every keystroke: send the last value only
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); }, []);

  // Subscribe to message updates
  useEffect(() => {
    const unsubscribe = notificationService.subscribe((updatedMessages) => {
      setMessages(updatedMessages);
      setUnreadCount(notificationService.getUnreadCount());
    });

    return unsubscribe;
  }, []);

  // Process cycle notifications when cycle settings change
  useEffect(() => {
    if (isCycleTrackingEnabled && cycleSettings) {
      // Process notifications immediately
      const newNotifications = processCycleNotifications(cycleSettings, settings);
      
      // Send push notifications for new messages if enabled
      if (settings.pushNotificationsEnabled) {
        newNotifications.forEach(notification => {
          // Send via server API for true push notifications
          sendPush(notification);
        });
      }
    }
  }, [cycleSettings, isCycleTrackingEnabled, settings]);

  // Process activity notifications when workouts change
  useEffect(() => {
    if (!isAuthenticated) return;
    const loadWorkouts = async () => {
      try {
        // Fetch all workouts for notifications (use large limit)
        const response = await fetch('/api/workouts?page=1&limit=1000', { credentials: 'include' });
        if (response.ok) {
          const data = await response.json();
          // Handle both new paginated format and old format
          const workouts = Array.isArray(data) ? data : (data.workouts || []);
          if (workouts.length > 0) {
            // Process activity notifications
            const activityNotifications = processActivityNotifications(workouts);
            
            // Process workout inactivity notifications
            const inactivityNotifications = processWorkoutInactivityNotifications(workouts, {
              workoutInactivityEnabled: settings.workoutInactivityEnabled,
              workoutInactivityDays: settings.workoutInactivityDays
            });
            
            // Combine all notifications
            const allNotifications = [...activityNotifications, ...inactivityNotifications];
            
            // Send push notifications for new messages if enabled
            if (settings.pushNotificationsEnabled) {
              allNotifications.forEach(notification => {
                // Send via server API for true push notifications
                sendPush(notification);
              });
            }
          }
        }
      } catch (error) {
        console.error('Error loading workouts for activity notifications:', error);
      }
    };

    loadWorkouts();
  }, [isAuthenticated, settings.pushNotificationsEnabled, settings.workoutInactivityEnabled, settings.workoutInactivityDays]);

  // Process test reminder notifications
  useEffect(() => {
    if (!isAuthenticated) return;
    const loadTestReminders = async () => {
      try {
        // Load test reminder settings
        const settingsResponse = await fetch('/api/test-reminder');
        if (settingsResponse.ok) {
          const reminderSettings = await settingsResponse.json();
          
          if (reminderSettings.testReminderEnabled && reminderSettings.testReminderInterval && reminderSettings.testReminderUnit) {
            // Load test results
            const testResultsResponse = await fetch('/api/fingerboard-test-results?protocolId=all');
            if (testResultsResponse.ok) {
              const testResults = await testResultsResponse.json();
              
              if (testResults.length > 0) {
                const testNotifications = processTestReminderNotifications(testResults, {
                  testReminderEnabled: reminderSettings.testReminderEnabled,
                  testReminderInterval: reminderSettings.testReminderInterval,
                  testReminderUnit: reminderSettings.testReminderUnit
                });
                
                // Send push notifications for new messages if enabled
                if (settings.pushNotificationsEnabled) {
                  testNotifications.forEach(notification => {
                    // Send via server API for true push notifications
                    sendPush(notification);
                  });
                }
              }
            }
          }
        }
      } catch (error) {
        console.error('Error loading test reminders:', error);
      }
    };

    loadTestReminders();
  }, [isAuthenticated, settings.pushNotificationsEnabled]);

  // Schedule daily cycle checks
  useEffect(() => {
    if (isCycleTrackingEnabled && cycleSettings) {
      const cleanup = scheduleDailyCycleCheck(cycleSettings);
      return cleanup;
    }
  }, [cycleSettings, isCycleTrackingEnabled]);

  // Schedule daily activity checks
  useEffect(() => {
    if (!isAuthenticated) return;
    // Fetch all workouts for scheduling (use large limit)
    const fetchWorkouts = async () => {
      const response = await fetch('/api/workouts?page=1&limit=1000', { credentials: 'include' });
      if (!response.ok) throw new Error(`Failed to load workouts: ${response.status}`);
      const data = await response.json();
      // Handle both new paginated format and old format
      return Array.isArray(data) ? data : (data.workouts || []);
    };

    const loadWorkoutsForScheduling = async () => {
      try {
        const workouts = await fetchWorkouts();
        if (workouts.length > 0) {
          // The daily checks reload workouts, so ones logged after page load are taken into account
          const activityCleanup = scheduleDailyActivityCheck(workouts, fetchWorkouts);
          const inactivityCleanup = scheduleDailyWorkoutInactivityCheck(workouts, {
            workoutInactivityEnabled: settings.workoutInactivityEnabled,
            workoutInactivityDays: settings.workoutInactivityDays
          }, fetchWorkouts);
          
          return () => {
            activityCleanup();
            inactivityCleanup();
          };
        }
      } catch (error) {
        console.error('Error loading workouts for activity scheduling:', error);
      }
      return () => {};
    };

    const cleanupPromise = loadWorkoutsForScheduling();
    return () => {
      cleanupPromise.then(cleanup => cleanup());
    };
  }, [isAuthenticated, settings.workoutInactivityEnabled, settings.workoutInactivityDays]);

  // Schedule daily test reminder checks
  useEffect(() => {
    if (!isAuthenticated) return;
    const loadTestRemindersForScheduling = async () => {
      try {
        const settingsResponse = await fetch('/api/test-reminder');
        if (settingsResponse.ok) {
          const reminderSettings = await settingsResponse.json();
          
          if (reminderSettings.testReminderEnabled && reminderSettings.testReminderInterval && reminderSettings.testReminderUnit) {
            const testResultsResponse = await fetch('/api/fingerboard-test-results?protocolId=all');
            if (testResultsResponse.ok) {
              const testResults = await testResultsResponse.json();
              
              if (testResults.length > 0) {
                const testCleanup = scheduleDailyTestReminderCheck(testResults, {
                  testReminderEnabled: reminderSettings.testReminderEnabled,
                  testReminderInterval: reminderSettings.testReminderInterval,
                  testReminderUnit: reminderSettings.testReminderUnit
                });
                
                return testCleanup;
              }
            }
          }
        }
      } catch (error) {
        console.error('Error loading test reminders for scheduling:', error);
      }
      return () => {};
    };

    const cleanupPromise = loadTestRemindersForScheduling();
    return () => {
      cleanupPromise.then(cleanup => cleanup());
    };
  }, [isAuthenticated]);

  const updateSettings = (newSettings: NotificationSettings) => {
    setSettings(newSettings);
    notificationService.saveSettings(newSettings);
    if (!isAuthenticated) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveProfilePreferences({ notificationSettings: syncedSettings(newSettings) });
    }, 800);
  };

  const addMessage = (message: Omit<NotificationMessage, 'id' | 'timestamp' | 'read'>): NotificationMessage => {
    return notificationService.addMessage(message);
  };

  const markAsRead = (messageId: string) => {
    notificationService.markAsRead(messageId);
  };

  const markAllAsRead = () => {
    notificationService.markAllAsRead();
  };

  const removeMessage = (messageId: string) => {
    notificationService.removeMessage(messageId);
  };

  const clearAllMessages = () => {
    notificationService.clearAllMessages();
  };

  const requestNotificationPermission = async (): Promise<boolean> => {
    const hasPermission = await notificationService.requestPermission();
    if (hasPermission) {
      updateSettings({ ...settings, pushNotificationsEnabled: true });
    }
    return hasPermission;
  };

  return (
    <NotificationContext.Provider
      value={{
        messages,
        unreadCount,
        settings,
        isMessagesPanelOpen,
        setIsMessagesPanelOpen,
        updateSettings,
        addMessage,
        markAsRead,
        markAllAsRead,
        removeMessage,
        clearAllMessages,
        requestNotificationPermission,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}
