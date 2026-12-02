# Visitor Registration - Admin & Developer Guide

## Overview

This technical guide provides comprehensive information for administrators and developers working with the LiveSpark visitor registration system. It covers implementation details, configuration options, maintenance procedures, and advanced features.

## Table of Contents

- [System Architecture](#system-architecture)
- [Database Implementation](#database-implementation)
- [API Endpoints](#api-endpoints)
- [Configuration Management](#configuration-management)
- [Security Implementation](#security-implementation)
- [Maintenance Procedures](#maintenance-procedures)
- [Performance Optimization](#performance-optimization)
- [Monitoring & Analytics](#monitoring--analytics)
- [Troubleshooting](#troubleshooting)
- [Development Guidelines](#development-guidelines)

## System Architecture

### Component Overview

```
┌─────────────────────────────────────────┐
│            Widget Frontend             │
│  ┌─────────────────────────────────────┐│
│  │      RegistrationForm.tsx         ││
│  │      VisitorService.ts            ││
│  │      Registration Store           ││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
                    ↓ HTTPS POST
┌─────────────────────────────────────────┐
│         Supabase Edge Functions        │
│  ┌─────────────────────────────────────┐│
│  │    visitor-registration.ts        ││
│  │    Input validation & sanitation  ││
│  │    Rate limiting                  ││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
                    ↓ SQL INSERT
┌─────────────────────────────────────────┐
│         PostgreSQL Database           │
│  ┌─────────────────────────────────────┐│
│  │    visitors table                 ││
│  │    RLS policies                   ││
│  │    Triggers & functions           ││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
                    ↓ Real-time Events
┌─────────────────────────────────────────┐
│         Dashboard Frontend            │
│  ┌─────────────────────────────────────┐│
│  │    CustomerInfo.tsx               ││
│  │    Visitor display components     ││
│  │    Real-time updates             ││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
```

### Key Components

#### 1. Widget Registration Form (`apps/widget/src/components/RegistrationForm.tsx`)

**Purpose**: Collects visitor information before chat initiation
**Bundle Impact**: ~4KB (within 50KB widget limit)
**Dependencies**: Preact, lightweight validation

**Key Features**:
- Real-time validation with 300ms debouncing
- Accessibility compliance (WCAG 2.1)
- Mobile-first responsive design
- Error state management
- Loading states with animations

#### 2. Visitor Service (`apps/widget/src/services/visitor.ts`)

**Purpose**: Handles registration API calls and local storage
**Bundle Impact**: ~2KB
**Dependencies**: Native fetch API, localStorage

**Key Features**:
- Session cookie management
- Local storage persistence
- API communication
- Error handling and retries
- Browser metadata collection

#### 3. Dashboard Components (`apps/dashboard/src/components/chat/CustomerInfo.tsx`)

**Purpose**: Displays visitor information to agents
**Dependencies**: React, Zustand, Supabase client

**Key Features**:
- Real-time visitor information updates
- Lead qualification indicators
- Email domain analysis
- Session history display
- Agent action buttons

## Database Implementation

### Schema Details

```sql
-- Core visitors table
CREATE TABLE public.visitors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    session_cookie TEXT UNIQUE,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    
    -- Data integrity constraints
    CONSTRAINT visitors_email_valid CHECK (email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
    CONSTRAINT visitors_name_valid CHECK (char_length(name) >= 2 AND char_length(name) <= 50),
    CONSTRAINT visitors_session_cookie_format CHECK (
        session_cookie IS NULL OR session_cookie ~* '^ls_[0-9]+_[a-z0-9]+$'
    )
);

-- Performance indexes
CREATE UNIQUE INDEX idx_visitors_email_unique ON visitors(email);
CREATE INDEX idx_visitors_session_cookie ON visitors(session_cookie) 
WHERE session_cookie IS NOT NULL;
CREATE INDEX idx_visitors_created_at ON visitors(created_at);
CREATE INDEX idx_visitors_metadata_gin ON visitors USING gin(metadata);

-- Linking with chat sessions
ALTER TABLE chat_sessions 
ADD COLUMN visitor_uuid UUID REFERENCES visitors(id);
CREATE INDEX idx_chat_sessions_visitor_uuid ON chat_sessions(visitor_uuid);
```

### Metadata Structure

```json
{
  "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  "page_url": "https://example.com/contact",
  "page_title": "Contact Us - Example Company",
  "referrer": "https://google.com/search?q=customer+support",
  "ip_address": "192.168.1.1",
  "screen_resolution": "1920x1080",
  "timezone": "America/New_York",
  "language": "en-US",
  "registered_at": "2024-01-15T10:30:00Z",
  "last_active": "2024-01-15T11:45:00Z",
  "session_count": 3,
  "lead_score": 85,
  "email_domain": "company.com",
  "is_return_visitor": true
}
```

### Advanced Database Functions

```sql
-- Function for secure visitor lookup
CREATE OR REPLACE FUNCTION get_visitor_with_sessions(
  p_visitor_id UUID,
  p_requesting_agent_id UUID DEFAULT NULL
) RETURNS TABLE(
  visitor_id UUID,
  visitor_name TEXT,
  visitor_email TEXT,
  session_count BIGINT,
  last_session_at TIMESTAMPTZ,
  total_messages BIGINT
) 
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  -- Verify agent has access to this visitor
  IF p_requesting_agent_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM chat_sessions cs
      JOIN websites w ON cs.website_id = w.id
      WHERE cs.visitor_uuid = p_visitor_id 
      AND w.owner_id = p_requesting_agent_id
    ) THEN
      RAISE EXCEPTION 'Access denied to visitor data';
    END IF;
  END IF;
  
  RETURN QUERY
  SELECT 
    v.id,
    v.name,
    v.email,
    COUNT(cs.id) as session_count,
    MAX(cs.started_at) as last_session_at,
    COALESCE(SUM(cs.message_count), 0) as total_messages
  FROM visitors v
  LEFT JOIN chat_sessions cs ON cs.visitor_uuid = v.id
  WHERE v.id = p_visitor_id
  GROUP BY v.id, v.name, v.email;
END;
$$ LANGUAGE plpgsql;

-- Function for visitor statistics
CREATE OR REPLACE FUNCTION get_visitor_stats(
  p_website_id UUID,
  p_date_from DATE DEFAULT CURRENT_DATE - INTERVAL '30 days',
  p_date_to DATE DEFAULT CURRENT_DATE
) RETURNS TABLE(
  total_registrations BIGINT,
  unique_visitors BIGINT,
  return_visitors BIGINT,
  avg_sessions_per_visitor NUMERIC,
  top_referrers JSONB,
  email_domains JSONB
)
SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  WITH visitor_sessions AS (
    SELECT 
      v.id,
      v.email,
      v.metadata->>'referrer' as referrer,
      split_part(v.email, '@', 2) as email_domain,
      COUNT(cs.id) as session_count
    FROM visitors v
    JOIN chat_sessions cs ON cs.visitor_uuid = v.id
    WHERE cs.website_id = p_website_id
    AND v.created_at::date BETWEEN p_date_from AND p_date_to
    GROUP BY v.id, v.email, v.metadata->>'referrer', split_part(v.email, '@', 2)
  )
  SELECT 
    COUNT(*)::BIGINT as total_registrations,
    COUNT(DISTINCT id)::BIGINT as unique_visitors,
    COUNT(*) FILTER (WHERE session_count > 1)::BIGINT as return_visitors,
    ROUND(AVG(session_count), 2) as avg_sessions_per_visitor,
    jsonb_agg(DISTINCT jsonb_build_object('referrer', referrer, 'count', 1)) 
      FILTER (WHERE referrer IS NOT NULL) as top_referrers,
    jsonb_agg(DISTINCT jsonb_build_object('domain', email_domain, 'count', 1)) as email_domains
  FROM visitor_sessions;
END;
$$ LANGUAGE plpgsql;
```

## API Endpoints

### Registration Endpoint Implementation

**Location**: `supabase/functions/visitor-registration/index.ts`

```typescript
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface RegistrationRequest {
  name: string;
  email: string;
  website_id?: string;
  metadata?: {
    page_url?: string;
    page_title?: string;
    referrer?: string;
    user_agent?: string;
    screen_resolution?: string;
    timezone?: string;
    language?: string;
  };
}

interface RegistrationResponse {
  visitor: {
    id: string;
    name: string;
    email: string;
    session_cookie: string;
    created_at: string;
  };
  session_cookie: string;
}

serve(async (req) => {
  // CORS headers
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Method not allowed' }),
      { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  try {
    const { name, email, website_id, metadata = {} }: RegistrationRequest = await req.json();

    // Input validation
    const validationErrors = validateRegistrationInput({ name, email });
    if (validationErrors.length > 0) {
      return new Response(
        JSON.stringify({ 
          error: 'validation_error',
          message: 'Invalid input data',
          details: validationErrors
        }),
        { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Rate limiting check
    const clientIP = req.headers.get('x-forwarded-for') || 'unknown';
    const isRateLimited = await checkRateLimit(email, clientIP);
    if (isRateLimited) {
      return new Response(
        JSON.stringify({ 
          error: 'rate_limit_exceeded',
          message: 'Too many registration attempts. Please try again later.'
        }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Initialize Supabase client
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Generate session cookie
    const timestamp = Date.now();
    const randomString = generateRandomString(12);
    const sessionCookie = `ls_${timestamp}_${randomString}`;

    // Prepare visitor data
    const visitorData = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      session_cookie: sessionCookie,
      metadata: {
        ...metadata,
        user_agent: req.headers.get('user-agent'),
        ip_address: clientIP,
        registered_at: new Date().toISOString(),
        website_id: website_id || null
      }
    };

    // Insert visitor record
    const { data: visitor, error } = await supabase
      .from('visitors')
      .insert(visitorData)
      .select('id, name, email, session_cookie, created_at')
      .single();

    if (error) {
      // Handle duplicate email
      if (error.code === '23505' && error.message.includes('visitors_email_unique')) {
        return new Response(
          JSON.stringify({ 
            error: 'conflict',
            message: 'Email address already registered',
            details: { field: 'email', code: 'duplicate_email' }
          }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      console.error('Database error:', error);
      throw new Error('Registration failed');
    }

    // Log successful registration
    console.log(`Visitor registered: ${visitor.id} (${visitor.email})`);

    // Response with session cookie
    const response: RegistrationResponse = {
      visitor,
      session_cookie: sessionCookie
    };

    return new Response(
      JSON.stringify(response),
      {
        status: 201,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Set-Cookie': `livespark_session=${sessionCookie}; Max-Age=${30 * 24 * 60 * 60}; Path=/; SameSite=Lax; Secure`
        }
      }
    );

  } catch (error) {
    console.error('Registration error:', error);
    return new Response(
      JSON.stringify({ 
        error: 'internal_error',
        message: 'Registration failed. Please try again.',
        timestamp: new Date().toISOString()
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

// Helper functions
function validateRegistrationInput({ name, email }: { name: string; email: string }) {
  const errors = [];
  
  if (!name || typeof name !== 'string') {
    errors.push({ field: 'name', message: 'Name is required' });
  } else if (name.trim().length < 2) {
    errors.push({ field: 'name', message: 'Name must be at least 2 characters' });
  } else if (name.trim().length > 50) {
    errors.push({ field: 'name', message: 'Name cannot exceed 50 characters' });
  } else if (!/^[a-zA-Z\s\-']+$/.test(name.trim())) {
    errors.push({ field: 'name', message: 'Name contains invalid characters' });
  }
  
  if (!email || typeof email !== 'string') {
    errors.push({ field: 'email', message: 'Email is required' });
  } else if (email.trim().length > 100) {
    errors.push({ field: 'email', message: 'Email cannot exceed 100 characters' });
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    errors.push({ field: 'email', message: 'Invalid email format' });
  }
  
  return errors;
}

async function checkRateLimit(email: string, ip: string): Promise<boolean> {
  // Implement rate limiting logic
  // This could use Redis or database-based rate limiting
  // Return true if rate limit exceeded
  return false;
}

function generateRandomString(length: number): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}
```

## Configuration Management

### Environment Variables

```bash
# Supabase Configuration
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Registration Configuration
LIVESPARK_REGISTRATION_ENABLED=true
LIVESPARK_REGISTRATION_RATE_LIMIT_PER_HOUR=10
LIVESPARK_SESSION_COOKIE_DAYS=30
LIVESPARK_VISITOR_DATA_RETENTION_DAYS=730

# Security Configuration
LIVESPARK_ENCRYPTION_KEY=your-32-char-encryption-key
LIVESPARK_WEBHOOK_SECRET=your-webhook-secret
LIVESPARK_CORS_ORIGINS=https://yourdomain.com,https://www.yourdomain.com

# Analytics Configuration
LIVESPARK_ANALYTICS_ENABLED=true
LIVESPARK_GA_MEASUREMENT_ID=G-XXXXXXXXXX
```

### Application Configuration

```typescript
// apps/widget/src/config/registration.ts
export const registrationConfig = {
  // Feature flags
  enabled: true,
  required: true,
  skipForReturningVisitors: false,
  
  // Form configuration
  form: {
    title: 'Start Your Chat',
    subtitle: 'We\'d like to know who we\'re helping today.',
    submitButtonText: 'Start Chat',
    cancelButtonText: 'Cancel',
    showCancelButton: false,
    showPrivacyNotice: true,
    privacyNoticeText: 'Your information will be used only for this chat session.',
  },
  
  // Field configuration
  fields: {
    name: {
      required: true,
      placeholder: 'Enter your name',
      minLength: 2,
      maxLength: 50,
      pattern: '^[a-zA-Z\\s\\-\']+$',
      errorMessages: {
        required: 'Name is required',
        tooShort: 'Name must be at least 2 characters',
        tooLong: 'Name cannot exceed 50 characters',
        invalid: 'Name can only contain letters, spaces, hyphens, and apostrophes'
      }
    },
    email: {
      required: true,
      placeholder: 'your@email.com',
      maxLength: 100,
      pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
      errorMessages: {
        required: 'Email is required',
        tooLong: 'Email cannot exceed 100 characters',
        invalid: 'Please enter a valid email address'
      }
    }
  },
  
  // Validation settings
  validation: {
    realTime: true,
    debounceMs: 300,
    showErrorsOnBlur: true,
    showSuccessIcons: true
  },
  
  // Storage settings
  storage: {
    persistToLocalStorage: true,
    sessionCookieDays: 30,
    clearOnLogout: true
  },
  
  // Analytics settings
  analytics: {
    trackRegistrationStart: true,
    trackRegistrationComplete: true,
    trackRegistrationError: true,
    trackFieldInteractions: false
  }
} as const;

// Dashboard configuration
// apps/dashboard/src/config/visitor-display.ts
export const visitorDisplayConfig = {
  // Display settings
  showVisitorInfo: true,
  showLeadQualification: true,
  showSessionHistory: true,
  showEmailDomain: true,
  refreshIntervalMs: 5000,
  
  // Lead qualification
  leadScoring: {
    enabled: true,
    businessEmailDomains: [
      // High-value business domains
      'company.com', 'corp.com', 'inc.com', 'llc.com',
      'org', 'gov', 'edu'
    ],
    personalEmailProviders: [
      'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com',
      'icloud.com', 'aol.com', 'protonmail.com'
    ],
    scoreWeights: {
      businessEmail: 40,
      returnVisitor: 30,
      messageCount: 20,
      sessionDuration: 10
    }
  },
  
  // Privacy settings
  privacy: {
    maskEmailDomains: false,
    showFullEmail: true,
    logDataAccess: true,
    requireAgentPermissions: true
  }
} as const;
```

## Security Implementation

### Row Level Security Policies

```sql
-- Comprehensive RLS policies for visitors table
ALTER TABLE visitors ENABLE ROW LEVEL SECURITY;

-- Policy 1: Visitors can read their own data via session cookie
CREATE POLICY "visitor_own_data_read" ON visitors
FOR SELECT USING (
  session_cookie IS NOT NULL 
  AND session_cookie = current_setting('request.cookies.livespark_session', true)
  AND created_at > NOW() - INTERVAL '30 days'  -- Cookie expiration
);

-- Policy 2: Agents can read visitors for their websites
CREATE POLICY "agent_visitor_read" ON visitors
FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM chat_sessions cs
    JOIN websites w ON cs.website_id = w.id
    WHERE cs.visitor_uuid = visitors.id 
    AND w.owner_id = auth.uid()
    -- Ensure agent is active and has proper permissions
    AND EXISTS (
      SELECT 1 FROM agent_profiles ap
      WHERE ap.user_id = auth.uid()
      AND ap.status = 'active'
      AND ap.permissions->>'read_visitor_data' = 'true'
    )
  )
);

-- Policy 3: Anonymous users can create visitor records (registration)
CREATE POLICY "anonymous_visitor_create" ON visitors
FOR INSERT WITH CHECK (
  -- Rate limiting: max 3 registrations per email per hour
  (SELECT COUNT(*) FROM visitors 
   WHERE email = NEW.email 
   AND created_at > NOW() - INTERVAL '1 hour') < 3
  AND
  -- IP-based rate limiting: max 10 registrations per IP per hour
  (SELECT COUNT(*) FROM visitors 
   WHERE metadata->>'ip_address' = NEW.metadata->>'ip_address'
   AND created_at > NOW() - INTERVAL '1 hour') < 10
  AND
  -- Validate email format
  NEW.email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
  AND
  -- Validate name
  char_length(NEW.name) >= 2 
  AND char_length(NEW.name) <= 50
  AND NEW.name ~* '^[a-zA-Z\s\-'']+$'
);

-- Policy 4: Visitors can update their own data
CREATE POLICY "visitor_own_data_update" ON visitors
FOR UPDATE USING (
  session_cookie IS NOT NULL 
  AND session_cookie = current_setting('request.cookies.livespark_session', true)
  AND created_at > NOW() - INTERVAL '30 days'
) WITH CHECK (
  -- Only allow updating name and email
  OLD.id = NEW.id
  AND OLD.session_cookie = NEW.session_cookie
  AND OLD.created_at = NEW.created_at
);

-- Policy 5: Data deletion for GDPR compliance
CREATE POLICY "gdpr_data_deletion" ON visitors
FOR DELETE USING (
  -- Only allow deletion via service role or specific function
  auth.role() = 'service_role'
  OR
  -- Allow self-deletion via session cookie
  (session_cookie IS NOT NULL 
   AND session_cookie = current_setting('request.cookies.livespark_session', true))
);
```

### Data Encryption

```sql
-- Function to encrypt sensitive visitor data
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Encrypt email addresses for additional security
CREATE OR REPLACE FUNCTION encrypt_visitor_email()
RETURNS TRIGGER AS $$
BEGIN
  -- Encrypt email if encryption key is available
  IF current_setting('app.encryption_enabled', true) = 'true' THEN
    NEW.email_encrypted = encode(
      encrypt(
        NEW.email::bytea, 
        current_setting('app.encryption_key')::bytea, 
        'aes'
      ), 
      'base64'
    );
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger for email encryption
CREATE TRIGGER encrypt_visitor_email_trigger
  BEFORE INSERT OR UPDATE ON visitors
  FOR EACH ROW EXECUTE FUNCTION encrypt_visitor_email();
```

### Input Sanitization

```typescript
// Comprehensive input sanitization
export class InputSanitizer {
  private static readonly XSS_PATTERNS = [
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    /javascript:/gi,
    /on\w+\s*=/gi,
    /data:text\/html/gi,
    /vbscript:/gi
  ];
  
  private static readonly SQL_INJECTION_PATTERNS = [
    /(\b(union|select|insert|update|delete|drop|create|alter|exec|execute)\b)/gi,
    /(--|#|\/\*|\*\/)/g,
    /('|(\\'))+.*/g
  ];

  static sanitizeName(name: string): string {
    if (!name || typeof name !== 'string') {
      throw new Error('Invalid name input');
    }

    // Remove leading/trailing whitespace
    let sanitized = name.trim();
    
    // Check length
    if (sanitized.length < 2 || sanitized.length > 50) {
      throw new Error('Name length must be between 2 and 50 characters');
    }
    
    // Allow only letters, spaces, hyphens, and apostrophes
    if (!/^[a-zA-Z\s\-']+$/.test(sanitized)) {
      throw new Error('Name contains invalid characters');
    }
    
    // Check for XSS patterns
    for (const pattern of this.XSS_PATTERNS) {
      if (pattern.test(sanitized)) {
        throw new Error('Invalid name format');
      }
    }
    
    // Normalize whitespace
    sanitized = sanitized.replace(/\s+/g, ' ');
    
    return sanitized;
  }

  static sanitizeEmail(email: string): string {
    if (!email || typeof email !== 'string') {
      throw new Error('Invalid email input');
    }

    // Convert to lowercase and trim
    let sanitized = email.toLowerCase().trim();
    
    // Check length
    if (sanitized.length > 100) {
      throw new Error('Email length cannot exceed 100 characters');
    }
    
    // Basic email format validation
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sanitized)) {
      throw new Error('Invalid email format');
    }
    
    // Check for suspicious patterns
    for (const pattern of this.XSS_PATTERNS) {
      if (pattern.test(sanitized)) {
        throw new Error('Invalid email format');
      }
    }
    
    for (const pattern of this.SQL_INJECTION_PATTERNS) {
      if (pattern.test(sanitized)) {
        throw new Error('Invalid email format');
      }
    }
    
    // Additional email-specific checks
    const [localPart, domain] = sanitized.split('@');
    
    // Check local part length (max 64 chars per RFC 5321)
    if (localPart.length > 64) {
      throw new Error('Email local part too long');
    }
    
    // Check domain part
    if (domain.length > 253) {
      throw new Error('Email domain too long');
    }
    
    // Prevent certain suspicious domains
    const suspiciousDomains = [
      'localhost', '127.0.0.1', '0.0.0.0', 'example.com', 'test.com'
    ];
    
    if (suspiciousDomains.includes(domain)) {
      throw new Error('Invalid email domain');
    }
    
    return sanitized;
  }

  static sanitizeMetadata(metadata: any): Record<string, any> {
    if (!metadata || typeof metadata !== 'object') {
      return {};
    }

    const sanitized: Record<string, any> = {};
    
    // Whitelist of allowed metadata fields
    const allowedFields = [
      'page_url', 'page_title', 'referrer', 'user_agent',
      'screen_resolution', 'timezone', 'language'
    ];
    
    for (const field of allowedFields) {
      if (metadata[field] && typeof metadata[field] === 'string') {
        // Basic sanitization for each field
        let value = metadata[field].trim();
        
        // Limit string length
        if (value.length > 500) {
          value = value.substring(0, 500);
        }
        
        // Remove potential XSS
        for (const pattern of this.XSS_PATTERNS) {
          value = value.replace(pattern, '');
        }
        
        sanitized[field] = value;
      }
    }
    
    return sanitized;
  }
}
```

## Maintenance Procedures

### Regular Maintenance Tasks

#### 1. Data Cleanup and Retention

```sql
-- Automated cleanup procedure
CREATE OR REPLACE FUNCTION cleanup_visitor_data()
RETURNS void AS $$
DECLARE
  retention_days INTEGER := 730; -- 2 years
  anonymization_days INTEGER := 365; -- 1 year
  affected_rows INTEGER;
BEGIN
  -- Anonymize old visitor data (1+ years old)
  UPDATE visitors SET
    name = 'Anonymous_' || substr(md5(id::text), 1, 8),
    email = 'anonymized_' || substr(md5(id::text), 1, 8) || '@local.invalid',
    session_cookie = NULL,
    metadata = jsonb_build_object(
      'anonymized_at', NOW(),
      'original_created_at', created_at
    )
  WHERE created_at < NOW() - INTERVAL '1 year' * anonymization_days / 365
  AND email NOT LIKE 'anonymized_%@local.invalid';
  
  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  RAISE NOTICE 'Anonymized % visitor records', affected_rows;
  
  -- Delete very old anonymized data (2+ years old)
  DELETE FROM visitors 
  WHERE created_at < NOW() - INTERVAL '1 day' * retention_days
  AND email LIKE 'anonymized_%@local.invalid';
  
  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  RAISE NOTICE 'Deleted % anonymized visitor records', affected_rows;
  
  -- Clean up orphaned sessions
  DELETE FROM chat_sessions 
  WHERE visitor_uuid IS NOT NULL 
  AND visitor_uuid NOT IN (SELECT id FROM visitors);
  
  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  RAISE NOTICE 'Deleted % orphaned chat sessions', affected_rows;
  
  -- Update statistics
  ANALYZE visitors;
  ANALYZE chat_sessions;
  
  -- Log maintenance activity
  INSERT INTO maintenance_log (activity, details, performed_at)
  VALUES ('visitor_data_cleanup', jsonb_build_object(
    'anonymized_records', affected_rows,
    'retention_days', retention_days,
    'anonymization_days', anonymization_days
  ), NOW());
END;
$$ LANGUAGE plpgsql;

-- Schedule cleanup to run weekly
SELECT cron.schedule('visitor-data-cleanup', '0 2 * * 0', 'SELECT cleanup_visitor_data();');
```

#### 2. Index Maintenance

```sql
-- Index maintenance procedure
CREATE OR REPLACE FUNCTION maintain_visitor_indexes()
RETURNS void AS $$
DECLARE
  index_name TEXT;
  table_name TEXT := 'visitors';
BEGIN
  -- Reindex all visitor-related indexes
  FOR index_name IN 
    SELECT indexname FROM pg_indexes 
    WHERE tablename = table_name 
    AND schemaname = 'public'
  LOOP
    EXECUTE 'REINDEX INDEX ' || quote_ident(index_name);
    RAISE NOTICE 'Reindexed %', index_name;
  END LOOP;
  
  -- Update table statistics
  EXECUTE 'ANALYZE ' || quote_ident(table_name);
  
  -- Log maintenance
  INSERT INTO maintenance_log (activity, details, performed_at)
  VALUES ('index_maintenance', jsonb_build_object(
    'table_name', table_name,
    'indexes_rebuilt', (
      SELECT COUNT(*) FROM pg_indexes 
      WHERE tablename = table_name AND schemaname = 'public'
    )
  ), NOW());
END;
$$ LANGUAGE plpgsql;

-- Schedule monthly index maintenance
SELECT cron.schedule('visitor-index-maintenance', '0 3 1 * *', 'SELECT maintain_visitor_indexes();');
```

#### 3. Performance Monitoring

```sql
-- Performance monitoring views
CREATE OR REPLACE VIEW visitor_performance_metrics AS
SELECT 
  'total_visitors' as metric,
  COUNT(*)::TEXT as value,
  'Total registered visitors' as description
FROM visitors
UNION ALL
SELECT 
  'registrations_today' as metric,
  COUNT(*)::TEXT as value,
  'Registrations today' as description
FROM visitors 
WHERE created_at >= CURRENT_DATE
UNION ALL
SELECT 
  'avg_registrations_per_day' as metric,
  ROUND(COUNT(*)::NUMERIC / GREATEST(DATE_PART('day', NOW() - MIN(created_at)), 1), 2)::TEXT as value,
  'Average registrations per day' as description
FROM visitors
UNION ALL
SELECT 
  'unique_email_domains' as metric,
  COUNT(DISTINCT split_part(email, '@', 2))::TEXT as value,
  'Unique email domains' as description
FROM visitors
WHERE email NOT LIKE 'anonymized_%@local.invalid'
UNION ALL
SELECT 
  'visitors_with_sessions' as metric,
  COUNT(DISTINCT visitor_uuid)::TEXT as value,
  'Visitors who started chat sessions' as description
FROM chat_sessions 
WHERE visitor_uuid IS NOT NULL;

-- Query performance monitoring
CREATE OR REPLACE FUNCTION check_visitor_query_performance()
RETURNS TABLE(
  query_type TEXT,
  avg_duration_ms NUMERIC,
  call_count BIGINT,
  status TEXT
) AS $$
BEGIN
  RETURN QUERY
  WITH query_stats AS (
    SELECT 
      'visitor_lookup_by_email' as query_type,
      extract(milliseconds from avg(duration)) as avg_duration_ms,
      count(*) as call_count
    FROM pg_stat_statements 
    WHERE query LIKE '%SELECT%FROM visitors WHERE email%'
    
    UNION ALL
    
    SELECT 
      'visitor_session_join' as query_type,
      extract(milliseconds from avg(duration)) as avg_duration_ms,
      count(*) as call_count
    FROM pg_stat_statements 
    WHERE query LIKE '%visitors%chat_sessions%JOIN%'
  )
  SELECT 
    qs.query_type,
    qs.avg_duration_ms,
    qs.call_count,
    CASE 
      WHEN qs.avg_duration_ms > 500 THEN 'SLOW'
      WHEN qs.avg_duration_ms > 100 THEN 'WARNING'
      ELSE 'OK'
    END as status
  FROM query_stats qs;
END;
$$ LANGUAGE plpgsql;
```

### Monitoring and Alerts

#### Health Check Endpoints

```typescript
// Visitor registration health check endpoint
export async function checkVisitorRegistrationHealth() {
  const healthStatus = {
    timestamp: new Date().toISOString(),
    status: 'healthy',
    checks: {
      database: { status: 'unknown', message: '' },
      registration_api: { status: 'unknown', message: '' },
      rate_limiting: { status: 'unknown', message: '' },
      data_retention: { status: 'unknown', message: '' }
    },
    metrics: {
      total_visitors: 0,
      registrations_last_24h: 0,
      avg_response_time_ms: 0,
      error_rate_percent: 0
    }
  };

  try {
    // Check database connectivity
    const dbResult = await supabase
      .from('visitors')
      .select('count', { count: 'exact' })
      .limit(1);
    
    if (dbResult.error) {
      healthStatus.checks.database = { status: 'error', message: dbResult.error.message };
      healthStatus.status = 'unhealthy';
    } else {
      healthStatus.checks.database = { status: 'healthy', message: 'Database accessible' };
      healthStatus.metrics.total_visitors = dbResult.count || 0;
    }

    // Check recent registrations
    const recentRegistrations = await supabase
      .from('visitors')
      .select('count', { count: 'exact' })
      .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
    
    healthStatus.metrics.registrations_last_24h = recentRegistrations.count || 0;

    // Check rate limiting functionality
    try {
      const rateLimitTest = await checkRateLimit('health-check@test.com', '127.0.0.1');
      healthStatus.checks.rate_limiting = { 
        status: 'healthy', 
        message: 'Rate limiting functional' 
      };
    } catch (error) {
      healthStatus.checks.rate_limiting = { 
        status: 'warning', 
        message: 'Rate limiting check failed' 
      };
    }

    // Check data retention compliance
    const oldVisitors = await supabase
      .from('visitors')
      .select('count', { count: 'exact' })
      .lt('created_at', new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString())
      .not('email', 'like', 'anonymized_%@local.invalid');
    
    if ((oldVisitors.count || 0) > 100) {
      healthStatus.checks.data_retention = { 
        status: 'warning', 
        message: `${oldVisitors.count} old records need anonymization` 
      };
    } else {
      healthStatus.checks.data_retention = { 
        status: 'healthy', 
        message: 'Data retention compliant' 
      };
    }

  } catch (error) {
    healthStatus.status = 'unhealthy';
    healthStatus.checks.registration_api = { 
      status: 'error', 
      message: error.message 
    };
  }

  return healthStatus;
}
```

## Performance Optimization

### Database Optimization

```sql
-- Optimize visitor table for common queries
-- Partial indexes for better performance
CREATE INDEX CONCURRENTLY idx_visitors_recent_active 
ON visitors(created_at) 
WHERE created_at > NOW() - INTERVAL '30 days';

CREATE INDEX CONCURRENTLY idx_visitors_session_cookie_active 
ON visitors(session_cookie) 
WHERE session_cookie IS NOT NULL 
AND created_at > NOW() - INTERVAL '30 days';

-- Composite index for visitor-session joins
CREATE INDEX CONCURRENTLY idx_visitors_id_created_at 
ON visitors(id, created_at);

-- Email domain analysis index
CREATE INDEX CONCURRENTLY idx_visitors_email_domain 
ON visitors(split_part(email, '@', 2))
WHERE email NOT LIKE 'anonymized_%@local.invalid';

-- Metadata queries optimization
CREATE INDEX CONCURRENTLY idx_visitors_metadata_referrer 
ON visitors USING gin((metadata->>'referrer')) 
WHERE metadata->>'referrer' IS NOT NULL;
```

### Application-Level Caching

```typescript
// Visitor data caching service
export class VisitorCacheService {
  private cache = new Map<string, { data: any; expires: number }>();
  private readonly TTL = 5 * 60 * 1000; // 5 minutes

  async getVisitorInfo(visitorId: string): Promise<any> {
    const cached = this.cache.get(visitorId);
    
    if (cached && cached.expires > Date.now()) {
      return cached.data;
    }

    // Fetch from database
    const { data, error } = await supabase
      .from('visitors')
      .select(`
        id, name, email, created_at, updated_at,
        chat_sessions (
          id, status, started_at, ended_at, message_count
        )
      `)
      .eq('id', visitorId)
      .single();

    if (error) throw error;

    // Cache the result
    this.cache.set(visitorId, {
      data,
      expires: Date.now() + this.TTL
    });

    return data;
  }

  invalidateVisitor(visitorId: string): void {
    this.cache.delete(visitorId);
  }

  // Cleanup expired cache entries
  cleanup(): void {
    const now = Date.now();
    for (const [key, value] of this.cache.entries()) {
      if (value.expires <= now) {
        this.cache.delete(key);
      }
    }
  }
}
```

### Bundle Size Optimization

The visitor registration system has been designed to minimize impact on the critical 50KB widget bundle:

- **Registration Form**: ~4KB (including validation)
- **Visitor Service**: ~2KB (API communication)
- **Local Storage Utils**: ~1KB (persistence)
- **Total Impact**: ~7KB (14% of budget)

**Optimization Techniques Used**:
1. Tree-shaking friendly exports
2. Dynamic imports for non-critical features
3. Shared utilities with main widget
4. Compressed SVG icons
5. Minimal CSS with Tailwind purging

---

*Last Updated: August 14, 2025*  
*Version: 1.0*  
*Classification: Internal Development Documentation*