# Visitor Data Security Guide

## Overview

This document outlines the comprehensive security measures, privacy protections, and compliance requirements for the LiveSpark visitor registration system. All visitor data handling follows industry best practices and regulatory requirements including GDPR, CCPA, and other privacy laws.

## Table of Contents

- [Security Architecture](#security-architecture)
- [Data Protection Principles](#data-protection-principles)
- [Access Controls](#access-controls)
- [PII Handling Procedures](#pii-handling-procedures)
- [Privacy Compliance](#privacy-compliance)
- [Security Best Practices](#security-best-practices)
- [Incident Response](#incident-response)
- [Audit & Monitoring](#audit--monitoring)
- [Compliance Requirements](#compliance-requirements)

## Security Architecture

### Multi-Layer Security Model

```
┌─────────────────────────────────────────┐
│           Frontend Widget               │
│  ┌─────────────────────────────────────┐│
│  │     Input Validation & XSS         ││
│  │        Prevention Layer            ││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
                    ↓ HTTPS
┌─────────────────────────────────────────┐
│         Supabase Edge Functions         │
│  ┌─────────────────────────────────────┐│
│  │    Rate Limiting & Authentication   ││
│  │          Validation Layer          ││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
                    ↓ Encrypted
┌─────────────────────────────────────────┐
│         PostgreSQL Database            │
│  ┌─────────────────────────────────────┐│
│  │      Row Level Security (RLS)      ││
│  │         Encryption at Rest         ││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
```

### Security Components

#### 1. Frontend Security
- **Input Sanitization**: All user input sanitized before processing
- **XSS Prevention**: Content Security Policy (CSP) headers enforced
- **Client-Side Validation**: Real-time input validation with pattern matching
- **Bundle Integrity**: Subresource Integrity (SRI) for CDN-hosted scripts

#### 2. Transport Security
- **TLS 1.3 Encryption**: All data in transit encrypted with modern protocols
- **Certificate Pinning**: API connections validate certificate chains
- **HSTS Headers**: HTTP Strict Transport Security enforced
- **Secure Cookies**: Session cookies with Secure and SameSite flags

#### 3. Backend Security
- **Edge Function Isolation**: Serverless functions with minimal attack surface
- **Authentication Tokens**: JWT tokens with short expiration times
- **Rate Limiting**: Per-IP and per-session request limits
- **Input Validation**: Server-side validation of all incoming data

#### 4. Database Security
- **Row Level Security**: PostgreSQL RLS policies enforce data isolation
- **Encryption at Rest**: AES-256 encryption for stored data
- **Connection Pooling**: Secure connection management with pgBouncer
- **Audit Logging**: Comprehensive access and modification tracking

## Data Protection Principles

### Data Minimization
```typescript
interface VisitorData {
  // Only collect essential information
  name: string;        // Required for personalization
  email: string;       // Required for follow-up communication
  
  // Optional metadata (minimal)
  metadata?: {
    user_agent?: string;    // For support purposes
    page_url?: string;      // For context
    page_title?: string;    // For context
    referrer?: string;      // For analytics
    registered_at: string; // For audit trail
  };
}
```

### Purpose Limitation
Visitor data is collected and used exclusively for:
1. **Primary Purpose**: Enabling chat support conversations
2. **Secondary Purpose**: Post-chat follow-up communications
3. **Analytics Purpose**: Improving service quality (anonymized)
4. **Legal Purpose**: Compliance with legal requirements

### Data Accuracy
```sql
-- Database constraints ensure data integrity
ALTER TABLE visitors ADD CONSTRAINT visitors_email_valid 
CHECK (email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$');

ALTER TABLE visitors ADD CONSTRAINT visitors_name_valid 
CHECK (char_length(name) >= 2 AND char_length(name) <= 50);
```

### Storage Limitation
```sql
-- Automatic data retention policy
CREATE OR REPLACE FUNCTION enforce_data_retention()
RETURNS void AS $$
BEGIN
  -- Archive visitors older than 2 years
  INSERT INTO visitors_archive 
  SELECT * FROM visitors 
  WHERE created_at < NOW() - INTERVAL '2 years';
  
  -- Delete archived records
  DELETE FROM visitors 
  WHERE created_at < NOW() - INTERVAL '2 years';
  
  -- Log retention action
  INSERT INTO audit_log (action, table_name, affected_count, timestamp)
  VALUES ('data_retention', 'visitors', ROW_COUNT, NOW());
END;
$$ LANGUAGE plpgsql;

-- Schedule retention job
SELECT cron.schedule('data-retention', '0 2 * * 0', 'SELECT enforce_data_retention();');
```

## Access Controls

### Row Level Security Policies

#### Visitor Data Access Policy
```sql
-- Visitors can only access their own data via session cookie
CREATE POLICY "visitor_own_data_access" ON visitors
FOR SELECT USING (
  -- Validate session cookie from request headers
  session_cookie IS NOT NULL 
  AND session_cookie = current_setting('request.cookies.visitor_session', true)
  -- Additional security: validate cookie age
  AND created_at > NOW() - INTERVAL '30 days'
);
```

#### Agent Access Policy
```sql
-- Agents can only access visitors for their websites
CREATE POLICY "agent_visitor_access" ON visitors
FOR SELECT USING (
  auth.uid() IS NOT NULL 
  AND EXISTS (
    SELECT 1 FROM chat_sessions cs
    JOIN websites w ON cs.website_id = w.id
    WHERE cs.visitor_uuid = visitors.id 
    AND w.owner_id = auth.uid()
    -- Additional security: verify agent is active
    AND EXISTS (
      SELECT 1 FROM agent_profiles ap
      WHERE ap.user_id = auth.uid()
      AND ap.status != 'suspended'
    )
  )
);
```

#### Registration Rate Limiting
```sql
-- Prevent abuse with rate limiting
CREATE POLICY "visitor_registration_rate_limit" ON visitors
FOR INSERT WITH CHECK (
  -- Max 3 registrations per email per hour
  (SELECT COUNT(*) FROM visitors 
   WHERE email = NEW.email 
   AND created_at > NOW() - INTERVAL '1 hour') < 3
  AND
  -- Max 10 registrations per IP per hour (via metadata)
  (SELECT COUNT(*) FROM visitors 
   WHERE metadata->>'ip_address' = NEW.metadata->>'ip_address'
   AND created_at > NOW() - INTERVAL '1 hour') < 10
);
```

### Function Security

#### Secure Search Path
```sql
-- Prevent search path injection attacks
ALTER FUNCTION is_visitor_session_owner(uuid, text) 
SET search_path = public, pg_catalog;

ALTER FUNCTION get_visitor_by_session(text) 
SET search_path = public, pg_catalog;

ALTER FUNCTION link_visitor_to_session(uuid, uuid) 
SET search_path = public, pg_catalog;
```

#### Security Definer Functions
```sql
-- Safe function for visitor lookups
CREATE OR REPLACE FUNCTION secure_get_visitor_info(
  p_session_cookie TEXT
) RETURNS TABLE(
  visitor_name TEXT,
  visitor_email TEXT,
  created_at TIMESTAMPTZ
) 
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  -- Validate session cookie format
  IF p_session_cookie !~ '^ls_[0-9a-z]+_[0-9a-z]+$' THEN
    RAISE EXCEPTION 'Invalid session cookie format';
  END IF;
  
  -- Validate cookie age (max 30 days)
  IF NOT EXISTS (
    SELECT 1 FROM visitors 
    WHERE session_cookie = p_session_cookie 
    AND created_at > NOW() - INTERVAL '30 days'
  ) THEN
    RAISE EXCEPTION 'Session cookie expired or invalid';
  END IF;
  
  RETURN QUERY
  SELECT name, email, visitors.created_at
  FROM visitors
  WHERE session_cookie = p_session_cookie;
END;
$$ LANGUAGE plpgsql;
```

## PII Handling Procedures

### Data Classification

#### Personally Identifiable Information (PII)
```typescript
interface PIIData {
  // Direct Identifiers
  email: string;           // HIGH RISK - Direct PII
  name: string;            // MEDIUM RISK - Quasi-identifier
  
  // Indirect Identifiers  
  ip_address?: string;     // MEDIUM RISK - Can be identifying
  user_agent?: string;     // LOW RISK - Device fingerprinting
  session_cookie?: string; // LOW RISK - Temporary identifier
}
```

#### Data Handling Matrix
| Data Type | Classification | Encryption | Access Level | Retention |
|-----------|---------------|------------|--------------|-----------|
| Email Address | HIGH PII | AES-256 | Agent + Owner | 2 years |
| Full Name | MEDIUM PII | AES-256 | Agent + Owner | 2 years |
| IP Address | MEDIUM PII | Hashed | System Only | 90 days |
| User Agent | LOW PII | Plain Text | Agent + Owner | 1 year |
| Session Cookie | LOW PII | Plain Text | Visitor Only | 30 days |

### Encryption Standards

#### Email Address Encryption
```sql
-- Encrypt email addresses for additional protection
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Function to encrypt emails
CREATE OR REPLACE FUNCTION encrypt_email(email_text TEXT)
RETURNS TEXT AS $$
BEGIN
  RETURN encode(
    encrypt(
      email_text::bytea, 
      current_setting('app.encryption_key')::bytea, 
      'aes'
    ), 
    'base64'
  );
END;
$$ LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER;

-- Function to decrypt emails
CREATE OR REPLACE FUNCTION decrypt_email(encrypted_email TEXT)
RETURNS TEXT AS $$
BEGIN
  RETURN convert_from(
    decrypt(
      decode(encrypted_email, 'base64'), 
      current_setting('app.encryption_key')::bytea, 
      'aes'
    ), 
    'UTF8'
  );
END;
$$ LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER;
```

#### Key Management
```bash
# Secure key storage in environment variables
export LIVESPARK_ENCRYPTION_KEY=$(openssl rand -hex 32)
export LIVESPARK_SIGNING_SECRET=$(openssl rand -hex 64)

# Database configuration
ALTER DATABASE livespark SET app.encryption_key = 'your-encryption-key-here';
```

### Data Anonymization

#### Automatic Anonymization
```sql
-- Anonymize old visitor data
CREATE OR REPLACE FUNCTION anonymize_old_visitors()
RETURNS void AS $$
BEGIN
  UPDATE visitors SET
    name = 'Anonymous_' || substr(md5(random()::text), 1, 8),
    email = substr(md5(random()::text), 1, 8) || '@anonymized.local',
    session_cookie = NULL,
    metadata = jsonb_build_object(
      'anonymized_at', NOW(),
      'original_record_count', 1
    )
  WHERE created_at < NOW() - INTERVAL '1 year'
  AND email NOT LIKE '%@anonymized.local';
  
  -- Log anonymization
  INSERT INTO audit_log (action, details, timestamp)
  VALUES ('anonymization', jsonb_build_object('affected_rows', ROW_COUNT), NOW());
END;
$$ LANGUAGE plpgsql;
```

## Privacy Compliance

### GDPR Compliance

#### Right to Access (Article 15)
```typescript
export class GDPRDataExporter {
  async exportVisitorData(visitorId: string): Promise<VisitorDataExport> {
    const visitor = await this.getVisitor(visitorId);
    const sessions = await this.getVisitorSessions(visitorId);
    const messages = await this.getVisitorMessages(visitorId);
    
    return {
      personal_data: {
        name: visitor.name,
        email: visitor.email,
        registration_date: visitor.created_at,
        last_updated: visitor.updated_at
      },
      activity_data: {
        total_sessions: sessions.length,
        total_messages: messages.length,
        websites_visited: [...new Set(sessions.map(s => s.website_id))],
        session_history: sessions.map(s => ({
          id: s.id,
          started_at: s.started_at,
          ended_at: s.ended_at,
          status: s.status
        }))
      },
      technical_data: {
        session_cookies: visitor.session_cookie ? ['Present'] : ['None'],
        ip_addresses: this.getIPHistory(visitorId),
        user_agents: this.getUserAgentHistory(visitorId)
      },
      processing_purposes: [
        'Customer support via live chat',
        'Service improvement analytics',
        'Legal compliance requirements'
      ],
      data_retention: {
        retention_period: '2 years from last activity',
        legal_basis: 'Legitimate interest (customer support)',
        next_review_date: this.calculateNextReview(visitor.updated_at)
      }
    };
  }
}
```

#### Right to Rectification (Article 16)
```sql
-- Secure visitor data update function
CREATE OR REPLACE FUNCTION update_visitor_data(
  p_visitor_id UUID,
  p_new_name TEXT DEFAULT NULL,
  p_new_email TEXT DEFAULT NULL,
  p_requester_type TEXT DEFAULT 'visitor'
) RETURNS BOOLEAN
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_old_record visitors%ROWTYPE;
  v_changes JSONB := '{}';
BEGIN
  -- Get current record for audit
  SELECT * INTO v_old_record FROM visitors WHERE id = p_visitor_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Visitor not found';
  END IF;
  
  -- Validate requester permissions
  IF p_requester_type = 'visitor' THEN
    -- Visitor can only update their own data via session cookie
    IF NOT EXISTS (
      SELECT 1 FROM visitors 
      WHERE id = p_visitor_id 
      AND session_cookie = current_setting('request.cookies.visitor_session', true)
    ) THEN
      RAISE EXCEPTION 'Access denied';
    END IF;
  ELSIF p_requester_type = 'agent' THEN
    -- Agent can update data for their website visitors
    IF NOT EXISTS (
      SELECT 1 FROM chat_sessions cs
      JOIN websites w ON cs.website_id = w.id
      WHERE cs.visitor_uuid = p_visitor_id 
      AND w.owner_id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'Access denied';
    END IF;
  END IF;
  
  -- Prepare update
  IF p_new_name IS NOT NULL AND p_new_name != v_old_record.name THEN
    v_changes := v_changes || jsonb_build_object('name', p_new_name);
  END IF;
  
  IF p_new_email IS NOT NULL AND p_new_email != v_old_record.email THEN
    v_changes := v_changes || jsonb_build_object('email', p_new_email);
  END IF;
  
  -- Perform update if changes exist
  IF jsonb_object_keys(v_changes) IS NOT NULL THEN
    UPDATE visitors SET
      name = COALESCE(p_new_name, name),
      email = COALESCE(p_new_email, email),
      updated_at = NOW()
    WHERE id = p_visitor_id;
    
    -- Audit log
    INSERT INTO audit_log (
      action, table_name, record_id, old_values, new_values, 
      performed_by, performed_at
    ) VALUES (
      'update', 'visitors', p_visitor_id, 
      row_to_json(v_old_record), v_changes,
      COALESCE(auth.uid()::text, 'visitor:' || p_visitor_id), NOW()
    );
  END IF;
  
  RETURN TRUE;
END;
$$ LANGUAGE plpgsql;
```

#### Right to Erasure (Article 17)
```sql
-- Secure data deletion with audit trail
CREATE OR REPLACE FUNCTION delete_visitor_data(
  p_visitor_id UUID,
  p_deletion_reason TEXT DEFAULT 'user_request'
) RETURNS BOOLEAN
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_visitor_record visitors%ROWTYPE;
  v_session_count INTEGER;
  v_message_count INTEGER;
BEGIN
  -- Get visitor record for audit
  SELECT * INTO v_visitor_record FROM visitors WHERE id = p_visitor_id;
  
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;
  
  -- Count related data
  SELECT COUNT(*) INTO v_session_count 
  FROM chat_sessions WHERE visitor_uuid = p_visitor_id;
  
  SELECT COUNT(*) INTO v_message_count 
  FROM chat_messages cm 
  JOIN chat_sessions cs ON cm.session_id = cs.id 
  WHERE cs.visitor_uuid = p_visitor_id;
  
  -- Create deletion audit record
  INSERT INTO data_deletion_log (
    visitor_id, visitor_email, deletion_reason, session_count, 
    message_count, deleted_by, deleted_at, original_data
  ) VALUES (
    p_visitor_id, v_visitor_record.email, p_deletion_reason,
    v_session_count, v_message_count, 
    COALESCE(auth.uid(), uuid_nil()), NOW(), 
    row_to_json(v_visitor_record)
  );
  
  -- Delete related data (cascading)
  DELETE FROM chat_messages 
  WHERE session_id IN (
    SELECT id FROM chat_sessions WHERE visitor_uuid = p_visitor_id
  );
  
  DELETE FROM chat_sessions WHERE visitor_uuid = p_visitor_id;
  
  -- Delete visitor record
  DELETE FROM visitors WHERE id = p_visitor_id;
  
  RETURN TRUE;
END;
$$ LANGUAGE plpgsql;
```

### CCPA Compliance

#### Data Categories and Business Purposes
```typescript
interface CCPADataMapping {
  categories: {
    identifiers: ['email', 'name', 'session_cookie'];
    internet_activity: ['page_url', 'user_agent', 'referrer'];
    geolocation: ['ip_address']; // Approximate location only
  };
  
  business_purposes: [
    'Providing customer support services',
    'Improving user experience',
    'Security and fraud prevention',
    'Legal compliance'
  ];
  
  third_party_sharing: 'none'; // Data not shared with third parties
  
  retention_period: '2 years from last activity';
  
  consumer_rights: [
    'Right to know what personal information is collected',
    'Right to delete personal information',
    'Right to opt-out of sale (N/A - we do not sell data)',
    'Right to non-discrimination'
  ];
}
```

## Security Best Practices

### Input Validation

#### Frontend Validation
```typescript
export class InputValidator {
  private static readonly NAME_PATTERN = /^[a-zA-Z\s\-']{2,50}$/;
  private static readonly EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  
  static validateName(name: string): ValidationResult {
    const trimmed = name.trim();
    
    if (!trimmed) {
      return { valid: false, error: 'Name is required' };
    }
    
    if (trimmed.length < 2) {
      return { valid: false, error: 'Name must be at least 2 characters' };
    }
    
    if (trimmed.length > 50) {
      return { valid: false, error: 'Name cannot exceed 50 characters' };
    }
    
    if (!this.NAME_PATTERN.test(trimmed)) {
      return { 
        valid: false, 
        error: 'Name can only contain letters, spaces, hyphens, and apostrophes' 
      };
    }
    
    // Check for suspicious patterns
    if (this.containsSuspiciousPatterns(trimmed)) {
      return { valid: false, error: 'Invalid name format' };
    }
    
    return { valid: true, value: trimmed };
  }
  
  static validateEmail(email: string): ValidationResult {
    const trimmed = email.trim().toLowerCase();
    
    if (!trimmed) {
      return { valid: false, error: 'Email is required' };
    }
    
    if (trimmed.length > 100) {
      return { valid: false, error: 'Email cannot exceed 100 characters' };
    }
    
    if (!this.EMAIL_PATTERN.test(trimmed)) {
      return { valid: false, error: 'Please enter a valid email address' };
    }
    
    // Check for disposable email domains
    if (this.isDisposableEmail(trimmed)) {
      return { valid: false, error: 'Disposable email addresses are not allowed' };
    }
    
    return { valid: true, value: trimmed };
  }
  
  private static containsSuspiciousPatterns(input: string): boolean {
    const suspiciousPatterns = [
      /<script/i,           // Script injection
      /javascript:/i,       // JavaScript protocol
      /on\w+\s*=/i,        // Event handlers
      /data:text\/html/i,   // Data URLs
      /\beval\b/i,         // Eval function
      /\b(alert|confirm|prompt)\b/i // Dialog functions
    ];
    
    return suspiciousPatterns.some(pattern => pattern.test(input));
  }
  
  private static isDisposableEmail(email: string): boolean {
    const disposableDomains = [
      '10minutemail.com', 'tempmail.org', 'guerrillamail.com',
      'mailinator.com', 'throwaway.email'
      // Add more as needed
    ];
    
    const domain = email.split('@')[1];
    return disposableDomains.includes(domain);
  }
}
```

#### Backend Validation
```typescript
// Edge Function validation
export function validateRegistrationData(data: any): ValidationResult {
  const errors: string[] = [];
  
  // Validate name
  if (!data.name || typeof data.name !== 'string') {
    errors.push('Name is required and must be a string');
  } else {
    const nameResult = InputValidator.validateName(data.name);
    if (!nameResult.valid) {
      errors.push(nameResult.error);
    }
  }
  
  // Validate email
  if (!data.email || typeof data.email !== 'string') {
    errors.push('Email is required and must be a string');
  } else {
    const emailResult = InputValidator.validateEmail(data.email);
    if (!emailResult.valid) {
      errors.push(emailResult.error);
    }
  }
  
  // Validate metadata if present
  if (data.metadata && typeof data.metadata !== 'object') {
    errors.push('Metadata must be an object');
  }
  
  return {
    valid: errors.length === 0,
    errors: errors.length > 0 ? errors : undefined
  };
}
```

### Content Security Policy

```http
Content-Security-Policy: 
  default-src 'self';
  script-src 'self' 'unsafe-eval' https://cdn.livespark.com;
  style-src 'self' 'unsafe-inline' https://cdn.livespark.com;
  font-src 'self' https://fonts.gstatic.com;
  img-src 'self' data: https:;
  connect-src 'self' https://*.supabase.co wss://*.supabase.co;
  frame-ancestors 'none';
  base-uri 'self';
  form-action 'self';
  object-src 'none';
  upgrade-insecure-requests;
```

### Rate Limiting

#### Application-Level Rate Limiting
```typescript
export class RateLimiter {
  private static readonly limits = new Map<string, number>();
  
  static checkRegistrationLimit(ip: string, email: string): boolean {
    const now = Date.now();
    const hour = Math.floor(now / (60 * 60 * 1000));
    
    // Check IP-based limits (10 per hour)
    const ipKey = `ip:${ip}:${hour}`;
    const ipCount = this.limits.get(ipKey) || 0;
    if (ipCount >= 10) {
      return false;
    }
    
    // Check email-based limits (3 per hour)
    const emailKey = `email:${email}:${hour}`;
    const emailCount = this.limits.get(emailKey) || 0;
    if (emailCount >= 3) {
      return false;
    }
    
    // Increment counters
    this.limits.set(ipKey, ipCount + 1);
    this.limits.set(emailKey, emailCount + 1);
    
    // Clean up old entries
    this.cleanup();
    
    return true;
  }
  
  private static cleanup(): void {
    const now = Date.now();
    const currentHour = Math.floor(now / (60 * 60 * 1000));
    
    for (const [key] of this.limits) {
      const keyHour = parseInt(key.split(':').pop() || '0');
      if (currentHour - keyHour > 1) {
        this.limits.delete(key);
      }
    }
  }
}
```

## Incident Response

### Security Incident Classification

#### Severity Levels
- **CRITICAL**: Data breach affecting PII of >100 visitors
- **HIGH**: Unauthorized access to visitor data
- **MEDIUM**: Attempted unauthorized access or suspicious activity
- **LOW**: Failed authentication attempts or minor security events

#### Response Procedures

```typescript
interface SecurityIncident {
  id: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  type: 'data_breach' | 'unauthorized_access' | 'injection_attempt' | 'rate_limit_exceeded';
  description: string;
  affected_records?: number;
  detected_at: Date;
  resolved_at?: Date;
  actions_taken: string[];
}

export class IncidentResponseManager {
  async handleSecurityIncident(incident: SecurityIncident): Promise<void> {
    // Log incident
    await this.logIncident(incident);
    
    // Immediate actions based on severity
    switch (incident.severity) {
      case 'critical':
        await this.handleCriticalIncident(incident);
        break;
      case 'high':
        await this.handleHighIncident(incident);
        break;
      case 'medium':
        await this.handleMediumIncident(incident);
        break;
      case 'low':
        await this.handleLowIncident(incident);
        break;
    }
    
    // Notify stakeholders
    await this.notifyStakeholders(incident);
  }
  
  private async handleCriticalIncident(incident: SecurityIncident): Promise<void> {
    // 1. Immediate containment
    await this.disableAffectedSystems();
    
    // 2. Preserve evidence
    await this.preserveAuditLogs();
    
    // 3. Assess impact
    const impact = await this.assessDataBreachImpact();
    
    // 4. Notify authorities (GDPR requires 72-hour notification)
    if (impact.requiresNotification) {
      await this.notifyDataProtectionAuthority(impact);
    }
    
    // 5. Notify affected individuals
    if (impact.affectedVisitors.length > 0) {
      await this.notifyAffectedVisitors(impact.affectedVisitors);
    }
  }
}
```

### Data Breach Response

#### 72-Hour Notification Template (GDPR)
```typescript
interface DataBreachNotification {
  incident_id: string;
  detected_at: Date;
  reported_at: Date;
  
  nature_of_breach: {
    categories_affected: string[];
    approximate_number_affected: number;
    description: string;
  };
  
  likely_consequences: string[];
  
  measures_taken: {
    containment: string[];
    assessment: string[];
    mitigation: string[];
  };
  
  contact_details: {
    dpo_name: string;
    dpo_email: string;
    dpo_phone: string;
  };
}
```

## Audit & Monitoring

### Comprehensive Audit Logging

```sql
-- Audit log table for all visitor data operations
CREATE TABLE audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action VARCHAR(50) NOT NULL,
  table_name VARCHAR(50) NOT NULL,
  record_id UUID,
  old_values JSONB,
  new_values JSONB,
  performed_by UUID,
  performed_at TIMESTAMPTZ DEFAULT NOW(),
  ip_address INET,
  user_agent TEXT,
  session_id TEXT
);

-- Trigger function for automatic audit logging
CREATE OR REPLACE FUNCTION audit_trigger_function()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO audit_log (action, table_name, record_id, old_values, performed_by, performed_at)
    VALUES (TG_OP, TG_TABLE_NAME, OLD.id, row_to_json(OLD), auth.uid(), NOW());
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO audit_log (action, table_name, record_id, old_values, new_values, performed_by, performed_at)
    VALUES (TG_OP, TG_TABLE_NAME, NEW.id, row_to_json(OLD), row_to_json(NEW), auth.uid(), NOW());
    RETURN NEW;
  ELSIF TG_OP = 'INSERT' THEN
    INSERT INTO audit_log (action, table_name, record_id, new_values, performed_by, performed_at)
    VALUES (TG_OP, TG_TABLE_NAME, NEW.id, row_to_json(NEW), auth.uid(), NOW());
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Apply audit trigger to visitors table
CREATE TRIGGER visitors_audit_trigger
  AFTER INSERT OR UPDATE OR DELETE ON visitors
  FOR EACH ROW EXECUTE FUNCTION audit_trigger_function();
```

### Security Monitoring

#### Real-time Security Metrics
```typescript
interface SecurityMetrics {
  failed_authentications: number;
  suspicious_ips: string[];
  rate_limit_violations: number;
  injection_attempts: number;
  data_access_anomalies: number;
  
  // Thresholds for alerts
  thresholds: {
    failed_auth_per_hour: 50;
    rate_limit_violations_per_hour: 10;
    injection_attempts_per_hour: 5;
  };
}

export class SecurityMonitor {
  async checkSecurityMetrics(): Promise<SecurityAlert[]> {
    const alerts: SecurityAlert[] = [];
    const metrics = await this.getSecurityMetrics();
    
    // Check for suspicious authentication patterns
    if (metrics.failed_authentications > metrics.thresholds.failed_auth_per_hour) {
      alerts.push({
        type: 'authentication_anomaly',
        severity: 'high',
        message: `High number of failed authentications: ${metrics.failed_authentications}`,
        action_required: 'Review authentication logs and consider IP blocking'
      });
    }
    
    // Check for injection attempts
    if (metrics.injection_attempts > metrics.thresholds.injection_attempts_per_hour) {
      alerts.push({
        type: 'injection_attempt',
        severity: 'critical',
        message: `Multiple injection attempts detected: ${metrics.injection_attempts}`,
        action_required: 'Immediate security review required'
      });
    }
    
    return alerts;
  }
}
```

## Compliance Requirements

### Regulatory Compliance Matrix

| Regulation | Applicable Requirements | Implementation Status |
|------------|------------------------|----------------------|
| **GDPR** | Lawful basis for processing | ✅ Legitimate interest documented |
| | Privacy by design | ✅ Minimal data collection |
| | Data subject rights | ✅ Access, rectification, erasure functions |
| | Breach notification | ✅ 72-hour notification process |
| | Data Protection Officer | ⚠️ Required for large operations |
| **CCPA** | Consumer right to know | ✅ Data categories documented |
| | Right to delete | ✅ Deletion function implemented |
| | Right to opt-out | ✅ No data sales (N/A) |
| | Non-discrimination | ✅ Equal service regardless of privacy choices |
| **SOX** | Financial data controls | ⚠️ If applicable to business |
| **HIPAA** | Healthcare data | ❌ Not applicable (non-healthcare) |
| **PCI DSS** | Payment data | ❌ No payment data collected |

### Compliance Reporting

```sql
-- Generate compliance report
CREATE OR REPLACE FUNCTION generate_compliance_report(
  p_start_date DATE,
  p_end_date DATE
) RETURNS JSONB AS $$
DECLARE
  v_report JSONB;
BEGIN
  SELECT jsonb_build_object(
    'reporting_period', jsonb_build_object(
      'start_date', p_start_date,
      'end_date', p_end_date
    ),
    'data_processing_summary', jsonb_build_object(
      'total_registrations', (
        SELECT COUNT(*) FROM visitors 
        WHERE created_at BETWEEN p_start_date AND p_end_date
      ),
      'data_deletions', (
        SELECT COUNT(*) FROM data_deletion_log 
        WHERE deleted_at BETWEEN p_start_date AND p_end_date
      ),
      'data_rectifications', (
        SELECT COUNT(*) FROM audit_log 
        WHERE action = 'UPDATE' 
        AND table_name = 'visitors'
        AND performed_at BETWEEN p_start_date AND p_end_date
      )
    ),
    'security_incidents', (
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'incident_id', id,
          'severity', severity,
          'type', incident_type,
          'resolved', resolved_at IS NOT NULL
        )
      ), '[]'::jsonb)
      FROM security_incidents 
      WHERE detected_at BETWEEN p_start_date AND p_end_date
    ),
    'data_retention_compliance', jsonb_build_object(
      'records_older_than_2_years', (
        SELECT COUNT(*) FROM visitors 
        WHERE created_at < NOW() - INTERVAL '2 years'
      ),
      'anonymized_records', (
        SELECT COUNT(*) FROM visitors 
        WHERE email LIKE '%@anonymized.local'
      )
    )
  ) INTO v_report;
  
  RETURN v_report;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

*Last Updated: August 13, 2025*  
*Classification: Internal Use*  
*Next Review: February 13, 2026*