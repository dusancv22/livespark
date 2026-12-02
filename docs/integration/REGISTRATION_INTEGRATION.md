# Registration Integration Guide

## Overview

This guide provides comprehensive instructions for integrating the LiveSpark visitor registration system into your application. The registration system requires minimal setup while providing maximum lead generation value.

## Table of Contents

- [Quick Start](#quick-start)
- [Widget Integration](#widget-integration)
- [Dashboard Setup](#dashboard-setup)
- [Database Configuration](#database-configuration)
- [API Integration](#api-integration)
- [WordPress Integration](#wordpress-integration)
- [Custom Integration](#custom-integration)
- [Configuration Options](#configuration-options)
- [Testing Integration](#testing-integration)
- [Troubleshooting](#troubleshooting)

## Quick Start

### 1. Basic Widget Setup

```html
<!-- Add to your website <head> section -->
<script>
  window.LiveSparkConfig = {
    websiteId: 'your-website-id-here',
    registrationRequired: true,
    apiUrl: 'https://your-project.supabase.co'
  };
</script>
<script src="https://cdn.livespark.com/widget.js" async></script>
```

### 2. Verify Installation

```javascript
// Check if widget loaded successfully
window.addEventListener('load', () => {
  if (window.LiveSpark) {
    console.log('✅ LiveSpark widget loaded successfully');
    console.log('Registration enabled:', window.LiveSpark.config.registrationRequired);
  } else {
    console.error('❌ LiveSpark widget failed to load');
  }
});
```

### 3. Test Registration Flow

1. Load your website with the widget
2. Click the chat button
3. Verify registration form appears
4. Complete form with test data
5. Confirm chat interface opens

## Widget Integration

### Standard HTML Integration

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  
  <!-- LiveSpark Configuration -->
  <script>
    window.LiveSparkConfig = {
      // Required Settings
      websiteId: 'uuid-of-your-website',
      apiUrl: 'https://your-project.supabase.co',
      
      // Registration Settings
      registrationRequired: true,
      registrationConfig: {
        title: 'Start Your Chat',
        subtitle: 'We\'d like to know who we\'re helping today.',
        fields: {
          name: {
            required: true,
            placeholder: 'Enter your name',
            validation: {
              minLength: 2,
              maxLength: 50,
              pattern: '^[a-zA-Z\\s\\-\']+$'
            }
          },
          email: {
            required: true,
            placeholder: 'your@email.com',
            validation: {
              maxLength: 100,
              pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$'
            }
          }
        }
      },
      
      // UI Customization
      ui: {
        theme: 'auto',  // 'light', 'dark', 'auto'
        position: 'bottom-right',
        buttonText: 'Chat with us',
        buttonIcon: '💬',
        colors: {
          primary: '#3b82f6',
          success: '#10b981',
          error: '#ef4444'
        }
      },
      
      // Callbacks
      onRegistrationComplete: function(visitor) {
        console.log('Visitor registered:', visitor);
        // Track conversion event
        gtag('event', 'lead_generated', {
          'event_category': 'chat',
          'event_label': 'registration_complete',
          'value': 1
        });
      },
      
      onRegistrationError: function(error) {
        console.error('Registration failed:', error);
        // Track error event
        gtag('event', 'registration_error', {
          'event_category': 'chat',
          'error_message': error.message
        });
      }
    };
  </script>
  
  <!-- Load Widget -->
  <script src="https://cdn.livespark.com/widget.js" async></script>
</head>
<body>
  <!-- Your website content -->
</body>
</html>
```

### React Integration

```tsx
// components/LiveSparkWidget.tsx
import { useEffect } from 'react';

interface LiveSparkWidgetProps {
  websiteId: string;
  registrationRequired?: boolean;
  onRegistrationComplete?: (visitor: any) => void;
}

export const LiveSparkWidget: React.FC<LiveSparkWidgetProps> = ({
  websiteId,
  registrationRequired = true,
  onRegistrationComplete
}) => {
  useEffect(() => {
    // Configure LiveSpark
    window.LiveSparkConfig = {
      websiteId,
      registrationRequired,
      apiUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      onRegistrationComplete: (visitor) => {
        console.log('Registration completed:', visitor);
        onRegistrationComplete?.(visitor);
        
        // Track with analytics
        if (typeof gtag !== 'undefined') {
          gtag('event', 'lead_generated', {
            'event_category': 'chat',
            'visitor_id': visitor.id,
            'email_domain': visitor.email.split('@')[1]
          });
        }
      }
    };

    // Load widget script
    const script = document.createElement('script');
    script.src = 'https://cdn.livespark.com/widget.js';
    script.async = true;
    script.onload = () => {
      console.log('✅ LiveSpark widget loaded');
    };
    script.onerror = () => {
      console.error('❌ Failed to load LiveSpark widget');
    };
    
    document.head.appendChild(script);

    // Cleanup
    return () => {
      script.remove();
      delete window.LiveSparkConfig;
      delete window.LiveSpark;
    };
  }, [websiteId, registrationRequired, onRegistrationComplete]);

  return null; // Widget renders itself
};

// Usage in your app
function App() {
  const handleRegistration = (visitor: any) => {
    // Send to CRM, analytics, etc.
    console.log('New lead:', visitor);
  };

  return (
    <div>
      {/* Your app content */}
      <LiveSparkWidget 
        websiteId="your-website-id"
        registrationRequired={true}
        onRegistrationComplete={handleRegistration}
      />
    </div>
  );
}
```

### Vue.js Integration

```vue
<!-- components/LiveSparkWidget.vue -->
<template>
  <div></div> <!-- Widget renders itself -->
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';

interface Props {
  websiteId: string;
  registrationRequired?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  registrationRequired: true
});

const emit = defineEmits<{
  registrationComplete: [visitor: any];
  registrationError: [error: Error];
}>();

onMounted(() => {
  // Configure LiveSpark
  window.LiveSparkConfig = {
    websiteId: props.websiteId,
    registrationRequired: props.registrationRequired,
    apiUrl: import.meta.env.VITE_SUPABASE_URL,
    
    onRegistrationComplete: (visitor: any) => {
      emit('registrationComplete', visitor);
    },
    
    onRegistrationError: (error: Error) => {
      emit('registrationError', error);
    }
  };

  // Load widget
  const script = document.createElement('script');
  script.src = 'https://cdn.livespark.com/widget.js';
  script.async = true;
  document.head.appendChild(script);
});

onUnmounted(() => {
  delete window.LiveSparkConfig;
  delete window.LiveSpark;
});
</script>

<!-- Usage -->
<template>
  <div>
    <LiveSparkWidget 
      :website-id="websiteId"
      :registration-required="true"
      @registration-complete="handleRegistration"
      @registration-error="handleError"
    />
  </div>
</template>
```

## Dashboard Setup

### Environment Configuration

```bash
# .env file for dashboard
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_ENABLE_VISITOR_REGISTRATION=true
VITE_VISITOR_DATA_RETENTION_DAYS=365
```

### Dashboard Configuration

```typescript
// src/config/registration.ts
export const registrationConfig = {
  enabled: true,
  features: {
    leadQualification: true,
    emailDomainAnalysis: true,
    returnVisitorDetection: true,
    realTimeVisitorUpdates: true
  },
  
  leadScoring: {
    highValueDomains: [
      // Business email domains get higher scores
      'company.com', 'organization.org', 'business.biz'
    ],
    excludePersonalEmails: [
      'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com'
    ],
    minimumEngagementScore: 50
  },
  
  dataRetention: {
    visitorDataDays: 365,
    inactiveSessionDays: 30,
    exportFormat: 'json' // or 'csv'
  }
};
```

### Agent Permissions

```sql
-- Create agent permission for visitor access
CREATE POLICY "Agents can access visitor data for their websites" 
ON visitors FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM chat_sessions cs
    JOIN websites w ON cs.website_id = w.id
    WHERE cs.visitor_uuid = visitors.id 
    AND w.owner_id = auth.uid()
  )
);
```

## Database Configuration

### Required Migrations

```sql
-- 1. Create visitors table (if not exists)
CREATE TABLE IF NOT EXISTS public.visitors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    session_cookie TEXT UNIQUE,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    
    -- Constraints
    CONSTRAINT visitors_email_valid CHECK (email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
    CONSTRAINT visitors_name_valid CHECK (char_length(name) >= 2 AND char_length(name) <= 50)
);

-- 2. Add unique constraint on email
CREATE UNIQUE INDEX IF NOT EXISTS idx_visitors_email_unique ON visitors(email);

-- 3. Add performance indexes
CREATE INDEX IF NOT EXISTS idx_visitors_session_cookie ON visitors(session_cookie) 
WHERE session_cookie IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_visitors_created_at ON visitors(created_at);

-- 4. Add visitor_uuid to chat_sessions (if not exists)
ALTER TABLE chat_sessions 
ADD COLUMN IF NOT EXISTS visitor_uuid UUID REFERENCES visitors(id);

-- 5. Index for session-visitor joins
CREATE INDEX IF NOT EXISTS idx_chat_sessions_visitor_uuid ON chat_sessions(visitor_uuid);
```

### RLS Policies Setup

```sql
-- Enable RLS
ALTER TABLE visitors ENABLE ROW LEVEL SECURITY;

-- Policy 1: Allow visitor own data access via session cookie
CREATE POLICY "visitor_own_data_access" ON visitors
FOR SELECT USING (
  session_cookie IS NOT NULL 
  AND session_cookie = current_setting('request.cookies.visitor_session', true)
);

-- Policy 2: Allow agents to access visitors for their websites
CREATE POLICY "agent_visitor_access" ON visitors
FOR SELECT USING (
  auth.uid() IS NOT NULL 
  AND EXISTS (
    SELECT 1 FROM chat_sessions cs
    JOIN websites w ON cs.website_id = w.id
    WHERE cs.visitor_uuid = visitors.id 
    AND w.owner_id = auth.uid()
  )
);

-- Policy 3: Allow visitor registration (INSERT)
CREATE POLICY "visitor_registration" ON visitors
FOR INSERT WITH CHECK (
  -- Rate limiting: max 3 registrations per email per hour
  (SELECT COUNT(*) FROM visitors 
   WHERE email = NEW.email 
   AND created_at > NOW() - INTERVAL '1 hour') < 3
);

-- Policy 4: Allow visitor to update own data
CREATE POLICY "visitor_update_own_data" ON visitors
FOR UPDATE USING (
  session_cookie IS NOT NULL 
  AND session_cookie = current_setting('request.cookies.visitor_session', true)
);
```

### Database Functions

```sql
-- Function to link visitor to chat session
CREATE OR REPLACE FUNCTION link_visitor_to_session(
  p_session_id UUID,
  p_visitor_id UUID
) RETURNS BOOLEAN AS $$
BEGIN
  UPDATE chat_sessions 
  SET visitor_uuid = p_visitor_id,
      updated_at = now()
  WHERE id = p_session_id;
  
  RETURN FOUND;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get visitor by session cookie
CREATE OR REPLACE FUNCTION get_visitor_by_session(
  p_session_cookie TEXT
) RETURNS TABLE(
  visitor_id UUID,
  visitor_name TEXT,
  visitor_email TEXT,
  created_at TIMESTAMPTZ
) AS $$
BEGIN
  RETURN QUERY
  SELECT id, name, email, visitors.created_at
  FROM visitors
  WHERE session_cookie = p_session_cookie;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

## API Integration

### Registration Endpoint

```typescript
// Edge Function: visitor-registration
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface RegistrationRequest {
  name: string;
  email: string;
  metadata?: Record<string, any>;
}

serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  try {
    const { name, email, metadata = {} }: RegistrationRequest = await req.json();

    // Validate input
    if (!name || !email) {
      return new Response(
        JSON.stringify({ error: 'Name and email are required' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Initialize Supabase client
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Generate session cookie
    const sessionCookie = `ls_${Date.now()}_${Math.random().toString(36).substr(2, 12)}`;

    // Register visitor
    const { data: visitor, error } = await supabase
      .from('visitors')
      .insert({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        session_cookie: sessionCookie,
        metadata: {
          ...metadata,
          user_agent: req.headers.get('user-agent'),
          ip_address: req.headers.get('x-forwarded-for') || 'unknown',
          registered_at: new Date().toISOString()
        }
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') { // Unique constraint violation
        return new Response(
          JSON.stringify({ error: 'Email address already registered' }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw error;
    }

    // Set session cookie in response
    const response = new Response(
      JSON.stringify({ visitor, sessionCookie }),
      { 
        status: 201,
        headers: { 
          'Content-Type': 'application/json',
          'Set-Cookie': `livespark_session=${sessionCookie}; Max-Age=${30 * 24 * 60 * 60}; Path=/; SameSite=Lax`
        }
      }
    );

    return response;

  } catch (error) {
    console.error('Registration error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
});
```

### Client-Side Registration

```typescript
// services/visitor-registration.ts
export class VisitorRegistrationService {
  private apiUrl: string;

  constructor(apiUrl: string) {
    this.apiUrl = apiUrl;
  }

  async registerVisitor(data: { name: string; email: string }): Promise<Visitor> {
    const response = await fetch(`${this.apiUrl}/functions/v1/visitor-registration`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAnonKey()}`
      },
      body: JSON.stringify({
        name: data.name.trim(),
        email: data.email.trim().toLowerCase(),
        metadata: {
          page_url: window.location.href,
          page_title: document.title,
          referrer: document.referrer || null,
          timestamp: new Date().toISOString()
        }
      })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Registration failed');
    }

    const { visitor, sessionCookie } = await response.json();
    
    // Store locally
    this.storeVisitorData(visitor);
    this.setSessionCookie(sessionCookie);

    return visitor;
  }

  private storeVisitorData(visitor: Visitor): void {
    try {
      localStorage.setItem('livespark_visitor', JSON.stringify(visitor));
    } catch (error) {
      console.warn('Failed to store visitor data:', error);
    }
  }

  private setSessionCookie(cookie: string): void {
    const expires = new Date();
    expires.setDate(expires.getDate() + 30);
    document.cookie = `livespark_session=${cookie}; expires=${expires.toUTCString()}; path=/; SameSite=Lax`;
  }

  private getAnonKey(): string {
    return window.LiveSparkConfig?.anonKey || '';
  }
}
```

## WordPress Integration

### Plugin Configuration

```php
<?php
// includes/class-livespark-registration.php

class LiveSpark_Registration {
    
    public function __construct() {
        add_action('wp_footer', array($this, 'render_widget_script'));
        add_action('wp_ajax_livespark_save_lead', array($this, 'save_lead_to_wordpress'));
        add_action('wp_ajax_nopriv_livespark_save_lead', array($this, 'save_lead_to_wordpress'));
    }
    
    public function render_widget_script() {
        $options = get_option('livespark_options', array());
        
        if (empty($options['website_id']) || !$options['registration_enabled']) {
            return;
        }
        
        ?>
        <script>
        window.LiveSparkConfig = {
            websiteId: '<?php echo esc_js($options['website_id']); ?>',
            apiUrl: '<?php echo esc_js($options['supabase_url']); ?>',
            registrationRequired: <?php echo $options['registration_required'] ? 'true' : 'false'; ?>,
            
            // WordPress-specific configuration
            wp: {
                ajaxUrl: '<?php echo admin_url('admin-ajax.php'); ?>',
                nonce: '<?php echo wp_create_nonce('livespark_nonce'); ?>',
                saveLeads: <?php echo $options['save_leads_wp'] ? 'true' : 'false'; ?>
            },
            
            // Callbacks for WordPress integration
            onRegistrationComplete: function(visitor) {
                // Save lead to WordPress
                if (window.LiveSparkConfig.wp.saveLeads) {
                    fetch(window.LiveSparkConfig.wp.ajaxUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                        body: new URLSearchParams({
                            action: 'livespark_save_lead',
                            nonce: window.LiveSparkConfig.wp.nonce,
                            visitor_data: JSON.stringify(visitor)
                        })
                    });
                }
                
                // Track with WordPress analytics
                if (typeof gtag !== 'undefined') {
                    gtag('event', 'lead_generated', {
                        'event_category': 'livespark',
                        'event_label': 'visitor_registration',
                        'visitor_id': visitor.id
                    });
                }
            }
        };
        </script>
        <script src="https://cdn.livespark.com/widget.js" async></script>
        <?php
    }
    
    public function save_lead_to_wordpress() {
        // Verify nonce
        if (!wp_verify_nonce($_POST['nonce'], 'livespark_nonce')) {
            wp_die('Security check failed');
        }
        
        $visitor_data = json_decode(stripslashes($_POST['visitor_data']), true);
        
        if (!$visitor_data || !$visitor_data['email']) {
            wp_send_json_error('Invalid visitor data');
        }
        
        // Create WordPress user or update existing
        $user = get_user_by('email', $visitor_data['email']);
        
        if (!$user) {
            $user_id = wp_insert_user(array(
                'user_login' => sanitize_user($visitor_data['email']),
                'user_email' => sanitize_email($visitor_data['email']),
                'display_name' => sanitize_text_field($visitor_data['name']),
                'role' => 'livespark_lead',
                'user_pass' => wp_generate_password()
            ));
            
            if (is_wp_error($user_id)) {
                wp_send_json_error('Failed to create user');
            }
        } else {
            $user_id = $user->ID;
        }
        
        // Save LiveSpark metadata
        update_user_meta($user_id, 'livespark_visitor_id', $visitor_data['id']);
        update_user_meta($user_id, 'livespark_registration_date', current_time('mysql'));
        update_user_meta($user_id, 'livespark_metadata', $visitor_data['metadata']);
        
        wp_send_json_success(array('user_id' => $user_id));
    }
}

new LiveSpark_Registration();
```

### WordPress Admin Interface

```php
<?php
// admin/class-livespark-admin.php

class LiveSpark_Admin {
    
    public function add_registration_settings($settings) {
        $registration_settings = array(
            'registration_section' => array(
                'title' => __('Visitor Registration', 'livespark'),
                'fields' => array(
                    'registration_required' => array(
                        'type' => 'checkbox',
                        'label' => __('Require visitor registration', 'livespark'),
                        'description' => __('Visitors must provide name and email before chatting', 'livespark'),
                        'default' => true
                    ),
                    'save_leads_wp' => array(
                        'type' => 'checkbox',
                        'label' => __('Save leads to WordPress', 'livespark'),
                        'description' => __('Create WordPress users for registered visitors', 'livespark'),
                        'default' => true
                    ),
                    'lead_role' => array(
                        'type' => 'select',
                        'label' => __('Lead user role', 'livespark'),
                        'options' => get_editable_roles(),
                        'default' => 'subscriber'
                    ),
                    'registration_title' => array(
                        'type' => 'text',
                        'label' => __('Registration form title', 'livespark'),
                        'default' => 'Start Your Chat'
                    ),
                    'registration_subtitle' => array(
                        'type' => 'textarea',
                        'label' => __('Registration form subtitle', 'livespark'),
                        'default' => 'We\'d like to know who we\'re helping today.'
                    )
                )
            )
        );
        
        return array_merge($settings, $registration_settings);
    }
    
    public function add_leads_page() {
        add_submenu_page(
            'livespark',
            __('Leads', 'livespark'),
            __('Leads', 'livespark'),
            'manage_options',
            'livespark-leads',
            array($this, 'render_leads_page')
        );
    }
    
    public function render_leads_page() {
        // Query WordPress users with LiveSpark data
        $leads = get_users(array(
            'meta_key' => 'livespark_visitor_id',
            'orderby' => 'registered',
            'order' => 'DESC'
        ));
        
        ?>
        <div class="wrap">
            <h1><?php _e('LiveSpark Leads', 'livespark'); ?></h1>
            
            <table class="wp-list-table widefat fixed striped">
                <thead>
                    <tr>
                        <th><?php _e('Name', 'livespark'); ?></th>
                        <th><?php _e('Email', 'livespark'); ?></th>
                        <th><?php _e('Registration Date', 'livespark'); ?></th>
                        <th><?php _e('Last Chat', 'livespark'); ?></th>
                        <th><?php _e('Actions', 'livespark'); ?></th>
                    </tr>
                </thead>
                <tbody>
                    <?php foreach ($leads as $lead): ?>
                    <tr>
                        <td><?php echo esc_html($lead->display_name); ?></td>
                        <td><?php echo esc_html($lead->user_email); ?></td>
                        <td><?php echo esc_html(get_user_meta($lead->ID, 'livespark_registration_date', true)); ?></td>
                        <td><?php echo esc_html(get_user_meta($lead->ID, 'livespark_last_chat', true)); ?></td>
                        <td>
                            <a href="<?php echo admin_url('user-edit.php?user_id=' . $lead->ID); ?>" class="button">
                                <?php _e('View Details', 'livespark'); ?>
                            </a>
                        </td>
                    </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        </div>
        <?php
    }
}
```

## Configuration Options

### Complete Configuration Reference

```typescript
interface LiveSparkConfig {
  // Required
  websiteId: string;
  apiUrl: string;
  
  // Registration Settings
  registrationRequired: boolean;
  registrationConfig: {
    title: string;
    subtitle: string;
    cancelable: boolean;
    fields: {
      name: FieldConfig;
      email: FieldConfig;
    };
  };
  
  // UI Settings
  ui: {
    theme: 'light' | 'dark' | 'auto';
    position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
    buttonText: string;
    buttonIcon: string;
    colors: ColorConfig;
    fonts: FontConfig;
    animations: AnimationConfig;
  };
  
  // Behavior Settings
  behavior: {
    autoOpen: boolean;
    autoOpenDelay: number;
    showOnPages: string[];
    hideOnPages: string[];
    triggerOnScroll: number; // Percentage
    triggerOnTime: number; // Seconds
    maxVisitorSessions: number;
  };
  
  // Callbacks
  onRegistrationStart?: () => void;
  onRegistrationComplete?: (visitor: Visitor) => void;
  onRegistrationError?: (error: Error) => void;
  onChatStart?: (session: ChatSession) => void;
  onMessageSent?: (message: ChatMessage) => void;
  onMessageReceived?: (message: ChatMessage) => void;
  
  // Analytics Integration
  analytics: {
    googleAnalytics: boolean;
    facebookPixel: boolean;
    customEvents: boolean;
    trackPageViews: boolean;
    trackRegistrations: boolean;
  };
  
  // Privacy Settings
  privacy: {
    gdprCompliant: boolean;
    cookieConsent: boolean;
    dataRetention: number; // Days
    anonymizeAfter: number; // Days
  };
  
  // Development Settings
  debug: boolean;
  apiKey?: string;
  environment: 'development' | 'staging' | 'production';
}

interface FieldConfig {
  required: boolean;
  placeholder: string;
  validation: {
    minLength?: number;
    maxLength?: number;
    pattern?: string;
    customValidator?: (value: string) => boolean | string;
  };
  errorMessages: {
    required: string;
    invalid: string;
    tooShort: string;
    tooLong: string;
  };
}
```

## Testing Integration

### Automated Testing

```javascript
// tests/registration-integration.test.js
describe('Registration Integration', () => {
  beforeEach(() => {
    // Setup test environment
    window.LiveSparkConfig = {
      websiteId: 'test-website-id',
      registrationRequired: true,
      apiUrl: 'http://localhost:3000'
    };
    
    // Mock API responses
    fetchMock.reset();
    fetchMock.post('/functions/v1/visitor-registration', {
      status: 201,
      body: {
        visitor: {
          id: 'test-visitor-id',
          name: 'Test User',
          email: 'test@example.com'
        },
        sessionCookie: 'test-cookie'
      }
    });
  });
  
  test('should load widget with registration enabled', async () => {
    // Load widget script
    await loadWidget();
    
    // Verify widget is loaded
    expect(window.LiveSpark).toBeDefined();
    expect(window.LiveSpark.config.registrationRequired).toBe(true);
  });
  
  test('should show registration form on chat button click', async () => {
    await loadWidget();
    
    // Click chat button
    const chatButton = document.querySelector('.livespark-chat-button');
    chatButton.click();
    
    // Verify registration form appears
    await waitFor(() => {
      const registrationForm = document.querySelector('.livespark-registration-form');
      expect(registrationForm).toBeVisible();
    });
  });
  
  test('should complete registration flow', async () => {
    await loadWidget();
    
    // Open registration form
    document.querySelector('.livespark-chat-button').click();
    
    // Fill form
    await fillForm({
      name: 'Test User',
      email: 'test@example.com'
    });
    
    // Submit form
    const submitButton = document.querySelector('.livespark-registration-submit');
    submitButton.click();
    
    // Verify registration success
    await waitFor(() => {
      expect(fetchMock.calls('/functions/v1/visitor-registration')).toHaveLength(1);
      expect(document.querySelector('.livespark-chat-interface')).toBeVisible();
    });
  });
  
  test('should handle registration errors', async () => {
    // Mock error response
    fetchMock.reset();
    fetchMock.post('/functions/v1/visitor-registration', {
      status: 409,
      body: { error: 'Email already registered' }
    });
    
    await loadWidget();
    
    // Try to register
    await completeRegistrationForm();
    
    // Verify error handling
    await waitFor(() => {
      const errorMessage = document.querySelector('.livespark-error-message');
      expect(errorMessage).toBeVisible();
      expect(errorMessage.textContent).toContain('Email already registered');
    });
  });
});
```

### Manual Testing Checklist

```markdown
## Registration Integration Testing

### Basic Functionality
- [ ] Widget loads successfully on website
- [ ] Chat button appears in correct position
- [ ] Registration form appears when chat button clicked
- [ ] Form validation works for name and email fields
- [ ] Successful registration opens chat interface
- [ ] Error messages display for invalid input

### Cross-browser Testing
- [ ] Chrome (latest)
- [ ] Firefox (latest)
- [ ] Safari (latest)
- [ ] Edge (latest)
- [ ] Mobile Safari (iOS)
- [ ] Chrome Mobile (Android)

### Integration Testing
- [ ] Widget works with existing website CSS
- [ ] No JavaScript conflicts with other scripts
- [ ] Performance impact is minimal (<100ms load time)
- [ ] Bundle size stays under 50KB
- [ ] GDPR compliance features work correctly

### Analytics Integration
- [ ] Registration events fire correctly
- [ ] Google Analytics tracks conversions
- [ ] Custom event callbacks execute
- [ ] Error tracking works properly

### Edge Cases
- [ ] Network disconnection during registration
- [ ] Duplicate email handling
- [ ] Very long names/emails
- [ ] Special characters in input
- [ ] Rapid multiple submissions
```

## Troubleshooting

### Common Integration Issues

#### Widget Not Loading
```javascript
// Debug widget loading
console.log('LiveSpark Config:', window.LiveSparkConfig);
console.log('Widget Script:', document.querySelector('[src*="widget.js"]'));

// Check for errors
window.addEventListener('error', (e) => {
  if (e.filename && e.filename.includes('widget.js')) {
    console.error('Widget Error:', e.error);
  }
});
```

#### Registration Form Not Appearing
```javascript
// Check configuration
if (!window.LiveSparkConfig.registrationRequired) {
  console.warn('Registration not enabled in config');
}

// Check for CSS conflicts
const widgetElements = document.querySelectorAll('[class*="livespark"]');
widgetElements.forEach(el => {
  const styles = getComputedStyle(el);
  if (styles.display === 'none' || styles.visibility === 'hidden') {
    console.warn('Widget element hidden by CSS:', el);
  }
});
```

#### API Connection Issues
```javascript
// Test API connectivity
async function testApiConnection() {
  try {
    const response = await fetch(`${window.LiveSparkConfig.apiUrl}/health`);
    console.log('API Status:', response.status);
  } catch (error) {
    console.error('API Connection Failed:', error);
  }
}

testApiConnection();
```

### Support Resources

- **Documentation**: [LiveSpark Docs](https://docs.livespark.com)
- **GitHub Issues**: [Report bugs](https://github.com/livespark/issues)
- **Community Forum**: [Get help](https://community.livespark.com)
- **Email Support**: support@livespark.com

---

*Last Updated: August 13, 2025*  
*Version: 1.0*  
*Status: Ready for Implementation*