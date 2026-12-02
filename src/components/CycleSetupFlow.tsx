'use client'

import { useState, useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { useCycle } from '@/contexts/CycleContext'
import { useNotifications } from '@/contexts/NotificationContext'
import CycleConsentModal from './CycleConsentModal'
import CycleSetupForm from './CycleSetupForm'
import { loadProfilePreferences, saveProfilePreferences } from '@/lib/user-profile-client'

export default function CycleSetupFlow() {
  const { data: session, status } = useSession()
  const { isCycleTrackingEnabled, isLoading, setCycleSettings } = useCycle()
  const { settings: notificationSettings, updateSettings: updateNotificationSettings } = useNotifications()
  const [showConsent, setShowConsent] = useState(false)
  const [showSetup, setShowSetup] = useState(false)
  const [hasCheckedConsent, setHasCheckedConsent] = useState(false)

  // Clean up cycle state when user logs out
  useEffect(() => {
    if (status === 'unauthenticated') {
      setShowConsent(false)
      setShowSetup(false)
      setHasCheckedConsent(false)
    }
  }, [status])

  // Show consent modal on first visit if cycle tracking is not enabled and the user hasn't said no
  // (on any device: the "no" is kept in the profile; an older "no" saved only on this device is moved there)
  useEffect(() => {
    if (isLoading || hasCheckedConsent || status !== 'authenticated') return
    let cancelled = false
    loadProfilePreferences().then(profile => {
      if (cancelled) return
      const declinedHere = (() => {
        try { return localStorage.getItem('cycle-consent-declined') === 'true' } catch { return false }
      })()
      if (declinedHere && profile && !profile.cycleConsentDeclined) {
        saveProfilePreferences({ cycleConsentDeclined: true })
      }
      if (!isCycleTrackingEnabled && !declinedHere && !profile?.cycleConsentDeclined) {
        setShowConsent(true)
      }
      setHasCheckedConsent(true)
    })
    return () => { cancelled = true }
  }, [isLoading, isCycleTrackingEnabled, hasCheckedConsent, status])

  // Don't show any cycle modals if user is not authenticated or during logout
  if (status === 'loading' || !session?.user) {
    return null
  }

  // Show loading state while checking for existing cycle data
  if (isLoading) {
    return null
  }

  // Only show consent if cycle tracking is not enabled
  if (isCycleTrackingEnabled) {
    return null
  }

  const handleConsentAccept = (latePeriodNotifications?: boolean) => {
    setShowConsent(false)
    setShowSetup(true)
    // Store the notification preference to pass to setup form
    if (typeof window !== 'undefined') {
      localStorage.setItem('temp-late-period-notifications', JSON.stringify(latePeriodNotifications))
    }
  }

  const handleConsentDecline = () => {
    setShowConsent(false)
    // User declined, remember this choice (on this device and in the profile)
    if (typeof window !== 'undefined') {
      localStorage.setItem('cycle-consent-declined', 'true')
    }
    saveProfilePreferences({ cycleConsentDeclined: true })
  }

  const handleSetupComplete = async (settings: { cycleLength: number; lastPeriodDate: Date; timezone: string; latePeriodNotifications?: boolean }) => {
    await setCycleSettings(settings, settings.latePeriodNotifications)
    // The late-period reminder check reads this setting (same one as the Profile > Settings checkbox)
    if (settings.latePeriodNotifications !== undefined) {
      updateNotificationSettings({ ...notificationSettings, latePeriodNotificationsEnabled: settings.latePeriodNotifications })
    }
    setShowSetup(false)
    // Clean up temporary storage
    if (typeof window !== 'undefined') {
      localStorage.removeItem('temp-late-period-notifications')
    }
  }

  const handleSetupCancel = () => {
    setShowSetup(false)
  }

  return (
    <>
      {showConsent && (
        <CycleConsentModal
          onAccept={handleConsentAccept}
          onDecline={handleConsentDecline}
        />
      )}
      {showSetup && (
        <CycleSetupForm
          onComplete={handleSetupComplete}
          onCancel={handleSetupCancel}
        />
      )}
    </>
  )
}
