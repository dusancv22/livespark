import { useEffect } from 'react'
import { useNotificationStore, type Notification } from '../store/notification-store'

export function useNotifications() {
  const store = useNotificationStore()

  return {
    notifications: store.notifications,
    soundEnabled: store.soundEnabled,
    addNotification: store.addNotification,
    removeNotification: store.removeNotification,
    clearAll: store.clearAll,
    setSoundEnabled: store.setSoundEnabled
  }
}

export function useNotificationPermission() {
  useEffect(() => {
    // Request notification permission on mount
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission()
    }
  }, [])

  const showBrowserNotification = (notification: Partial<Notification>) => {
    if ('Notification' in window && Notification.permission === 'granted') {
      const browserNotification = new Notification(notification.title || 'LiveSpark', {
        body: notification.message,
        icon: '/favicon.ico',
        tag: notification.id,
        requireInteraction: notification.persistent
      })

      // Auto close after duration
      if (!notification.persistent && notification.duration) {
        setTimeout(() => {
          browserNotification.close()
        }, notification.duration)
      }

      return browserNotification
    }
    return null
  }

  return {
    permission: 'Notification' in window ? Notification.permission : 'denied',
    showBrowserNotification,
    isSupported: 'Notification' in window
  }
}