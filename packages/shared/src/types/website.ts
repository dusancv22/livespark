export interface WidgetConfig {
  theme?: {
    primaryColor?: string;
    fontFamily?: string;
    borderRadius?: number;
  };
  position?: {
    side?: 'right' | 'left';
    bottom?: number;
    right?: number;
    left?: number;
  };
  behavior?: {
    autoOpen?: boolean;
    autoOpenDelay?: number;
    showOnPages?: string[];
    hideOnPages?: string[];
    workingHours?: {
      enabled: boolean;
      timezone: string;
      schedule: {
        [day: string]: {
          enabled: boolean;
          start: string;
          end: string;
        };
      };
    };
  };
  messages?: {
    welcomeMessage?: string;
    offlineMessage?: string;
    placeholderText?: string;
  };
  features?: {
    fileUpload?: boolean;
    emojiPicker?: boolean;
    typingIndicator?: boolean;
    readReceipts?: boolean;
  };
}

export interface Website {
  id: string;
  name: string;
  domain: string;
  owner_id: string;
  widget_config: WidgetConfig;
  created_at: string;
  updated_at: string;
}

export interface CreateWebsiteRequest {
  name: string;
  domain: string;
  widget_config?: WidgetConfig;
}

export interface UpdateWebsiteRequest {
  name?: string;
  domain?: string;
  widget_config?: WidgetConfig;
}