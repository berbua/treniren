// Preferences kept in the user profile so they follow the user across devices: language, the cycle-tracking
// "no thanks" and the reminder switches. Each device moves its old localStorage value up once, when the
// profile doesn't have one yet.

export interface ProfilePreferences {
  language?: string | null
  cycleConsentDeclined?: boolean
  notificationSettings?: Record<string, unknown> | null
}

// One request per page load, shared by the language and notification providers
let profilePromise: Promise<ProfilePreferences | null> | null = null

export const loadProfilePreferences = (): Promise<ProfilePreferences | null> => {
  profilePromise ??= fetch('/api/user-profile', { credentials: 'include' })
    .then(response => (response.ok ? response.json() : null))
    .catch(() => null)
    .then(profile => {
      // A failed load (offline) is tried again next time
      if (!profile) profilePromise = null
      return profile
    })
  return profilePromise
}

export const forgetProfilePreferences = () => {
  profilePromise = null
}

export const saveProfilePreferences = async (preferences: ProfilePreferences): Promise<void> => {
  try {
    const response = await fetch('/api/user-profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(preferences),
    })
    if (!response.ok) console.error('Failed to save preferences:', response.status)
  } catch (error) {
    console.error('Failed to save preferences:', error)
  }
}
