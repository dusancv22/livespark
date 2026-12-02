import { create } from 'zustand'

export type NotificationType = 'success' | 'error' | 'warning' | 'info'

export interface Notification {
  id: string
  type: NotificationType
  title: string
  message?: string
  duration?: number
  persistent?: boolean
  action?: {
    label: string
    onClick: () => void
  }
  createdAt: number
}

interface NotificationState {
  notifications: Notification[]
  soundEnabled: boolean
}

interface NotificationActions {
  addNotification: (notification: Omit<Notification, 'id' | 'createdAt'>) => void
  removeNotification: (id: string) => void
  clearAll: () => void
  setSoundEnabled: (enabled: boolean) => void
}

export const useNotificationStore = create<NotificationState & NotificationActions>()(
  (set, get) => ({
    // State
    notifications: [],
    soundEnabled: true,

    // Actions
    addNotification: (notification) => {
      const id = Math.random().toString(36).substr(2, 9)
      const newNotification: Notification = {
        ...notification,
        id,
        createdAt: Date.now(),
        duration: notification.duration ?? 5000
      }

      set(state => ({
        notifications: [...state.notifications, newNotification]
      }))

      // Play notification sound
      if (get().soundEnabled && notification.type !== 'info') {
        playNotificationSound(notification.type)
      }

      // Auto remove if not persistent
      if (!notification.persistent && newNotification.duration && newNotification.duration > 0) {
        setTimeout(() => {
          get().removeNotification(id)
        }, newNotification.duration)
      }
    },

    removeNotification: (id) => {
      set(state => ({
        notifications: state.notifications.filter(n => n.id !== id)
      }))
    },

    clearAll: () => {
      set({ notifications: [] })
    },

    setSoundEnabled: (enabled) => {
      set({ soundEnabled: enabled })
    }
  })
)

// Notification sound utility
function playNotificationSound(type: NotificationType) {
  try {
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
    
    const frequencies: Record<NotificationType, number> = {
      success: 800,
      error: 400,
      warning: 600,
      info: 500
    }

    const oscillator = audioContext.createOscillator()
    const gainNode = audioContext.createGain()

    oscillator.connect(gainNode)
    gainNode.connect(audioContext.destination)

    oscillator.frequency.value = frequencies[type]
    oscillator.type = 'sine'

    gainNode.gain.setValueAtTime(0, audioContext.currentTime)
    gainNode.gain.linearRampToValueAtTime(0.1, audioContext.currentTime + 0.01)
    gainNode.gain.linearRampToValueAtTime(0, audioContext.currentTime + 0.3)

    oscillator.start(audioContext.currentTime)
    oscillator.stop(audioContext.currentTime + 0.3)
  } catch (error) {
    // Fallback for browsers without Web Audio API
    console.warn('Could not play notification sound:', error)
  }
}

// Convenience functions
export const notify = {
  success: (title: string, message?: string, options?: Partial<Notification>) => {
    useNotificationStore.getState().addNotification({
      type: 'success',
      title,
      message,
      ...options
    })
  },
  error: (title: string, message?: string, options?: Partial<Notification>) => {
    useNotificationStore.getState().addNotification({
      type: 'error',
      title,
      message,
      persistent: true, // Errors should be persistent by default
      ...options
    })
  },
  warning: (title: string, message?: string, options?: Partial<Notification>) => {
    useNotificationStore.getState().addNotification({
      type: 'warning',
      title,
      message,
      ...options
    })
  },
  info: (title: string, message?: string, options?: Partial<Notification>) => {
    useNotificationStore.getState().addNotification({
      type: 'info',
      title,
      message,
      ...options
    })
  }
}