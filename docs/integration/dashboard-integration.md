# Dashboard Integration Guide

## Overview

This guide covers integrating and customizing the LiveSpark dashboard with the visitor registration system. The dashboard provides agents with comprehensive visitor information, lead qualification tools, and real-time updates for enhanced customer service.

## Table of Contents

- [Dashboard Setup](#dashboard-setup)
- [Visitor Information Display](#visitor-information-display)
- [Lead Qualification Features](#lead-qualification-features)
- [Real-time Updates](#real-time-updates)
- [Agent Workflow Integration](#agent-workflow-integration)
- [Customization Options](#customization-options)
- [Analytics Integration](#analytics-integration)
- [Performance Optimization](#performance-optimization)
- [Security Configuration](#security-configuration)
- [Troubleshooting](#troubleshooting)

## Dashboard Setup

### Environment Configuration

```bash
# .env file for dashboard
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_ENABLE_VISITOR_REGISTRATION=true
VITE_VISITOR_DATA_RETENTION_DAYS=365
VITE_ENABLE_LEAD_SCORING=true
VITE_ENABLE_EMAIL_DOMAIN_ANALYSIS=true
```

### Dashboard Configuration

```typescript
// apps/dashboard/src/config/registration.ts
export const registrationConfig = {
  enabled: true,
  
  features: {
    visitorInfoPanel: true,
    leadQualification: true,
    emailDomainAnalysis: true,
    returnVisitorDetection: true,
    realTimeVisitorUpdates: true,
    visitorHistoryTracking: true,
    exportVisitorData: true
  },
  
  leadScoring: {
    enabled: true,
    
    // High-value email domains (business emails get higher scores)
    highValueDomains: [
      'company.com', 'corp.com', 'inc.com', 'llc.com',
      'enterprise.com', 'business.com', 'org', 'gov'
    ],
    
    // Personal email providers (lower lead scores)
    personalEmailProviders: [
      'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com',
      'icloud.com', 'aol.com', 'protonmail.com', 'tutanota.com'
    ],
    
    // Lead scoring weights
    scoreWeights: {
      businessEmail: 40,     // Business domain email
      returnVisitor: 30,     // Has chatted before
      messageCount: 20,      // Engagement level
      sessionDuration: 10    // Time spent chatting
    },
    
    // Score thresholds
    thresholds: {
      high: 80,     // High-quality lead
      medium: 50,   // Medium-quality lead
      low: 0        // Low-quality lead
    }
  },
  
  visitorDisplay: {
    showEmailDomain: true,
    showRegistrationDate: true,
    showLastActive: true,
    showSessionCount: true,
    showLeadScore: true,
    
    // Auto-refresh visitor data
    refreshInterval: 5000, // 5 seconds
    
    // Date format options
    dateFormat: 'MMM dd, yyyy',
    timeFormat: 'HH:mm',
    
    // Privacy settings
    maskEmail: false,        // Set to true to mask emails (jo**@example.com)
    maskPartialName: false   // Set to true to mask names (John D.)
  },
  
  dataRetention: {
    visitorDataDays: 365,      // How long to keep visitor data
    inactiveSessionDays: 30,   // Auto-close inactive sessions
    exportFormat: 'json',      // 'json' or 'csv'
    enableAutoCleanup: true    // Automatic old data cleanup
  },
  
  notifications: {
    newRegistration: true,     // Notify on new visitor registration
    returnVisitor: true,       // Notify when visitor returns
    highValueLead: true,       // Notify for high-value leads
    playSound: true,          // Audio notifications
    showDesktopNotifications: true
  }
} as const;
```

### Agent Permissions Setup

```sql
-- Create agent permissions for visitor data access
CREATE POLICY "agents_can_view_website_visitors" ON visitors
FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM chat_sessions cs
    JOIN websites w ON cs.website_id = w.id
    WHERE cs.visitor_uuid = visitors.id 
    AND w.owner_id = auth.uid()
    -- Ensure agent has visitor data access permission
    AND EXISTS (
      SELECT 1 FROM agent_profiles ap
      WHERE ap.user_id = auth.uid()
      AND ap.status = 'active'
      AND (ap.permissions->>'view_visitor_data')::boolean = true
    )
  )
);

-- Create policy for visitor data export
CREATE POLICY "agents_can_export_visitor_data" ON visitors
FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM agent_profiles ap
    JOIN websites w ON w.owner_id = auth.uid()
    WHERE ap.user_id = auth.uid()
    AND ap.status = 'active'
    AND (ap.permissions->>'export_visitor_data')::boolean = true
  )
);
```

## Visitor Information Display

### CustomerInfo Component Integration

```tsx
// apps/dashboard/src/components/chat/CustomerInfo.tsx
import React, { useState, useEffect } from 'react';
import { useVisitorStore } from '../../store/visitor-store';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Avatar, AvatarFallback } from '../ui/avatar';
import { Mail, User, Clock, MessageSquare, Star } from 'lucide-react';

interface CustomerInfoProps {
  sessionId: string;
  visitorId?: string;
}

export function CustomerInfo({ sessionId, visitorId }: CustomerInfoProps) {
  const { 
    currentVisitor, 
    isLoading, 
    fetchVisitorInfo,
    getLeadScore,
    getVisitorStats
  } = useVisitorStore();

  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (visitorId) {
      fetchVisitorInfo(visitorId);
    }
  }, [visitorId, fetchVisitorInfo]);

  const handleRefresh = async () => {
    if (!visitorId) return;
    
    setRefreshing(true);
    try {
      await fetchVisitorInfo(visitorId, { forceRefresh: true });
    } finally {
      setRefreshing(false);
    }
  };

  const handleExportData = async () => {
    if (!visitorId) return;
    
    try {
      const exportData = await exportVisitorData(visitorId);
      downloadFile(exportData, `visitor-${visitorId}-data.json`);
    } catch (error) {
      console.error('Failed to export visitor data:', error);
      showNotification('Failed to export data', 'error');
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 animate-pulse">
        <div className="h-4 bg-gray-200 rounded w-3/4"></div>
        <div className="h-4 bg-gray-200 rounded w-1/2"></div>
        <div className="h-4 bg-gray-200 rounded w-2/3"></div>
      </div>
    );
  }

  if (!currentVisitor) {
    return (
      <div className="p-4 text-center text-gray-500">
        <User className="mx-auto h-8 w-8 mb-2" />
        <p>No visitor information available</p>
      </div>
    );
  }

  const leadScore = getLeadScore(currentVisitor);
  const stats = getVisitorStats(currentVisitor);

  return (
    <div className="bg-white border rounded-lg p-4 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">Visitor Information</h3>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <Clock className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleExportData}
            title="Export visitor data"
          >
            Export
          </Button>
        </div>
      </div>

      {/* Visitor Profile */}
      <div className="flex items-start gap-3">
        <Avatar className="h-12 w-12">
          <AvatarFallback>
            {currentVisitor.name.split(' ').map(n => n[0]).join('')}
          </AvatarFallback>
        </Avatar>
        
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h4 className="font-medium truncate">{currentVisitor.name}</h4>
            {currentVisitor.is_return_visitor && (
              <Badge variant="secondary" className="text-xs">
                Returning
              </Badge>
            )}
          </div>
          
          <div className="flex items-center gap-1 text-sm text-gray-600 mb-2">
            <Mail className="h-3 w-3" />
            <span className="truncate">{currentVisitor.email}</span>
          </div>

          {/* Lead Score */}
          <LeadScoreBadge score={leadScore} />
        </div>
      </div>

      {/* Visitor Statistics */}
      <div className="grid grid-cols-2 gap-4 pt-4 border-t">
        <div className="text-center">
          <div className="text-2xl font-bold text-blue-600">
            {stats.totalSessions}
          </div>
          <div className="text-xs text-gray-500">Total Sessions</div>
        </div>
        
        <div className="text-center">
          <div className="text-2xl font-bold text-green-600">
            {stats.totalMessages}
          </div>
          <div className="text-xs text-gray-500">Messages Sent</div>
        </div>
      </div>

      {/* Visitor Details */}
      <div className="space-y-3 pt-4 border-t">
        <div className="flex justify-between text-sm">
          <span className="text-gray-500">First Visit:</span>
          <span>{formatDate(currentVisitor.created_at)}</span>
        </div>
        
        {currentVisitor.last_active && (
          <div className="flex justify-between text-sm">
            <span className="text-gray-500">Last Active:</span>
            <span>{formatRelativeTime(currentVisitor.last_active)}</span>
          </div>
        )}
        
        {currentVisitor.email_domain && (
          <div className="flex justify-between text-sm">
            <span className="text-gray-500">Email Domain:</span>
            <span className="font-mono text-xs">
              {currentVisitor.email_domain}
            </span>
          </div>
        )}

        {stats.avgSessionDuration > 0 && (
          <div className="flex justify-between text-sm">
            <span className="text-gray-500">Avg. Session:</span>
            <span>{formatDuration(stats.avgSessionDuration)}</span>
          </div>
        )}
      </div>

      {/* Session History (if available) */}
      {stats.recentSessions.length > 0 && (
        <div className="pt-4 border-t">
          <h5 className="text-sm font-medium mb-2">Recent Sessions</h5>
          <div className="space-y-2">
            {stats.recentSessions.slice(0, 3).map(session => (
              <div key={session.id} className="flex justify-between text-xs">
                <span className="text-gray-500">
                  {formatDate(session.started_at)}
                </span>
                <span className={`px-2 py-1 rounded text-xs ${
                  session.status === 'ended' 
                    ? 'bg-green-100 text-green-800' 
                    : 'bg-yellow-100 text-yellow-800'
                }`}>
                  {session.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div className="pt-4 border-t">
        <div className="flex gap-2">
          <Button 
            size="sm" 
            variant="outline"
            onClick={() => sendEmailToVisitor(currentVisitor)}
            className="flex-1"
          >
            <Mail className="h-3 w-3 mr-1" />
            Email
          </Button>
          <Button 
            size="sm" 
            variant="outline"
            onClick={() => viewVisitorHistory(currentVisitor)}
            className="flex-1"
          >
            <MessageSquare className="h-3 w-3 mr-1" />
            History
          </Button>
        </div>
      </div>
    </div>
  );
}

// Lead Score Badge Component
function LeadScoreBadge({ score }: { score: number }) {
  const getScoreColor = (score: number) => {
    if (score >= 80) return 'bg-green-100 text-green-800';
    if (score >= 50) return 'bg-yellow-100 text-yellow-800';
    return 'bg-gray-100 text-gray-800';
  };

  const getScoreLabel = (score: number) => {
    if (score >= 80) return 'High Quality Lead';
    if (score >= 50) return 'Medium Quality Lead';
    return 'Standard Lead';
  };

  return (
    <div className="flex items-center gap-2">
      <div className={`px-2 py-1 rounded-full text-xs font-medium ${getScoreColor(score)}`}>
        <Star className="h-3 w-3 inline mr-1" />
        {score}/100
      </div>
      <span className="text-xs text-gray-500">{getScoreLabel(score)}</span>
    </div>
  );
}
```

### Visitor Store Implementation

```typescript
// apps/dashboard/src/store/visitor-store.ts
import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { registrationConfig } from '../config/registration';

interface Visitor {
  id: string;
  name: string;
  email: string;
  email_domain: string;
  created_at: string;
  updated_at: string;
  last_active?: string;
  is_return_visitor: boolean;
  session_count: number;
  total_messages: number;
  metadata: Record<string, any>;
}

interface VisitorSession {
  id: string;
  status: 'waiting' | 'active' | 'ended';
  started_at: string;
  ended_at?: string;
  message_count: number;
  agent_name?: string;
}

interface VisitorStats {
  totalSessions: number;
  totalMessages: number;
  avgSessionDuration: number;
  recentSessions: VisitorSession[];
}

interface VisitorStore {
  currentVisitor: Visitor | null;
  visitorStats: VisitorStats | null;
  isLoading: boolean;
  error: string | null;
  
  // Actions
  fetchVisitorInfo: (visitorId: string, options?: { forceRefresh?: boolean }) => Promise<void>;
  updateVisitor: (visitor: Visitor) => void;
  clearVisitor: () => void;
  
  // Computed values
  getLeadScore: (visitor: Visitor) => number;
  getVisitorStats: (visitor: Visitor) => VisitorStats;
  isHighValueLead: (visitor: Visitor) => boolean;
}

export const useVisitorStore = create<VisitorStore>((set, get) => ({
  currentVisitor: null,
  visitorStats: null,
  isLoading: false,
  error: null,

  fetchVisitorInfo: async (visitorId: string, options = {}) => {
    const { forceRefresh = false } = options;
    
    // Skip if already loading or data exists (unless force refresh)
    if (!forceRefresh && (get().isLoading || get().currentVisitor?.id === visitorId)) {
      return;
    }

    set({ isLoading: true, error: null });

    try {
      // Fetch visitor with session data
      const { data: visitor, error: visitorError } = await supabase
        .from('visitors')
        .select(`
          *,
          chat_sessions (
            id,
            status,
            started_at,
            ended_at,
            message_count,
            agent_profiles (
              display_name
            )
          )
        `)
        .eq('id', visitorId)
        .single();

      if (visitorError) throw visitorError;

      // Process visitor data
      const processedVisitor: Visitor = {
        ...visitor,
        email_domain: visitor.email.split('@')[1],
        is_return_visitor: visitor.chat_sessions?.length > 1,
        session_count: visitor.chat_sessions?.length || 0,
        total_messages: visitor.chat_sessions?.reduce(
          (sum: number, session: any) => sum + (session.message_count || 0), 
          0
        ) || 0
      };

      // Calculate stats
      const stats: VisitorStats = {
        totalSessions: processedVisitor.session_count,
        totalMessages: processedVisitor.total_messages,
        avgSessionDuration: calculateAvgSessionDuration(visitor.chat_sessions),
        recentSessions: visitor.chat_sessions?.slice(0, 5).map((session: any) => ({
          id: session.id,
          status: session.status,
          started_at: session.started_at,
          ended_at: session.ended_at,
          message_count: session.message_count,
          agent_name: session.agent_profiles?.display_name
        })) || []
      };

      set({ 
        currentVisitor: processedVisitor, 
        visitorStats: stats,
        isLoading: false,
        error: null
      });

      // Notify about high-value leads
      if (get().isHighValueLead(processedVisitor)) {
        showHighValueLeadNotification(processedVisitor);
      }

    } catch (error) {
      console.error('Failed to fetch visitor info:', error);
      set({ 
        isLoading: false, 
        error: error.message || 'Failed to fetch visitor information'
      });
    }
  },

  updateVisitor: (visitor: Visitor) => {
    set({ currentVisitor: visitor });
  },

  clearVisitor: () => {
    set({ 
      currentVisitor: null, 
      visitorStats: null,
      error: null 
    });
  },

  getLeadScore: (visitor: Visitor) => {
    const config = registrationConfig.leadScoring;
    let score = 0;

    // Business email scoring
    if (config.highValueDomains.includes(visitor.email_domain)) {
      score += config.scoreWeights.businessEmail;
    } else if (config.personalEmailProviders.includes(visitor.email_domain)) {
      score += 10; // Lower score for personal emails
    } else {
      score += 25; // Medium score for unknown domains
    }

    // Return visitor scoring
    if (visitor.is_return_visitor) {
      score += config.scoreWeights.returnVisitor;
    }

    // Message engagement scoring
    const messageScore = Math.min(
      (visitor.total_messages / 10) * config.scoreWeights.messageCount,
      config.scoreWeights.messageCount
    );
    score += messageScore;

    // Session duration scoring (if available)
    const stats = get().visitorStats;
    if (stats && stats.avgSessionDuration > 0) {
      const durationScore = Math.min(
        (stats.avgSessionDuration / 600) * config.scoreWeights.sessionDuration, // 600 seconds = 10 minutes
        config.scoreWeights.sessionDuration
      );
      score += durationScore;
    }

    return Math.round(Math.min(score, 100));
  },

  getVisitorStats: (visitor: Visitor) => {
    return get().visitorStats || {
      totalSessions: visitor.session_count,
      totalMessages: visitor.total_messages,
      avgSessionDuration: 0,
      recentSessions: []
    };
  },

  isHighValueLead: (visitor: Visitor) => {
    const score = get().getLeadScore(visitor);
    return score >= registrationConfig.leadScoring.thresholds.high;
  }
}));

// Helper functions
function calculateAvgSessionDuration(sessions: any[]): number {
  if (!sessions || sessions.length === 0) return 0;

  const completedSessions = sessions.filter(s => s.ended_at);
  if (completedSessions.length === 0) return 0;

  const totalDuration = completedSessions.reduce((sum, session) => {
    const start = new Date(session.started_at).getTime();
    const end = new Date(session.ended_at).getTime();
    return sum + (end - start);
  }, 0);

  return Math.round(totalDuration / completedSessions.length / 1000); // Return in seconds
}

function showHighValueLeadNotification(visitor: Visitor) {
  if (registrationConfig.notifications.highValueLead) {
    // Show desktop notification
    if (registrationConfig.notifications.showDesktopNotifications && 'Notification' in window) {
      new Notification('High-Value Lead Detected!', {
        body: `${visitor.name} (${visitor.email}) has started a chat`,
        icon: '/livespark-icon.png',
        tag: `visitor-${visitor.id}`
      });
    }

    // Play sound notification
    if (registrationConfig.notifications.playSound) {
      const audio = new Audio('/notification-sound.mp3');
      audio.play().catch(console.warn);
    }
  }
}
```

## Lead Qualification Features

### Lead Scoring Algorithm

```typescript
// apps/dashboard/src/services/lead-scoring.ts
export interface LeadScoringFactors {
  emailDomain: string;
  isReturnVisitor: boolean;
  messageCount: number;
  sessionDuration: number;
  pageViews: number;
  referrerType: 'direct' | 'search' | 'social' | 'referral';
  timeOnSite: number;
  deviceType: 'desktop' | 'mobile' | 'tablet';
}

export class LeadScoringService {
  private static readonly SCORING_WEIGHTS = {
    EMAIL_DOMAIN: {
      business: 40,      // company.com, corp.com, etc.
      education: 35,     // .edu domains
      government: 30,    // .gov domains
      nonprofit: 25,     // .org domains
      unknown: 20,       // Unknown domain
      personal: 10       // gmail.com, yahoo.com, etc.
    },
    BEHAVIORAL: {
      returnVisitor: 30,
      messageEngagement: 20,
      sessionDuration: 10,
      pageViews: 5,
      timeOnSite: 5
    },
    CONTEXT: {
      directTraffic: 15,     // Came directly to site
      searchTraffic: 10,     // Found via search
      referralTraffic: 8,    // Referred from another site
      socialTraffic: 5,      // From social media
      desktopDevice: 5,      // Using desktop (business context)
      mobileDevice: 0        // Mobile usage
    }
  };

  static calculateLeadScore(factors: LeadScoringFactors): {
    totalScore: number;
    breakdown: Record<string, number>;
    qualityLevel: 'high' | 'medium' | 'low';
    recommendations: string[];
  } {
    const breakdown: Record<string, number> = {};
    
    // Email domain scoring
    breakdown.emailDomain = this.scoreEmailDomain(factors.emailDomain);
    
    // Behavioral scoring
    breakdown.returnVisitor = factors.isReturnVisitor 
      ? this.SCORING_WEIGHTS.BEHAVIORAL.returnVisitor 
      : 0;
    
    breakdown.messageEngagement = Math.min(
      (factors.messageCount / 5) * this.SCORING_WEIGHTS.BEHAVIORAL.messageEngagement,
      this.SCORING_WEIGHTS.BEHAVIORAL.messageEngagement
    );
    
    breakdown.sessionDuration = Math.min(
      (factors.sessionDuration / 600) * this.SCORING_WEIGHTS.BEHAVIORAL.sessionDuration,
      this.SCORING_WEIGHTS.BEHAVIORAL.sessionDuration
    );
    
    breakdown.pageViews = Math.min(
      factors.pageViews * this.SCORING_WEIGHTS.BEHAVIORAL.pageViews,
      20 // Max 20 points for page views
    );
    
    breakdown.timeOnSite = Math.min(
      (factors.timeOnSite / 300) * this.SCORING_WEIGHTS.BEHAVIORAL.timeOnSite,
      this.SCORING_WEIGHTS.BEHAVIORAL.timeOnSite
    );
    
    // Contextual scoring
    breakdown.trafficSource = this.SCORING_WEIGHTS.CONTEXT[
      `${factors.referrerType}Traffic` as keyof typeof this.SCORING_WEIGHTS.CONTEXT
    ] || 0;
    
    breakdown.deviceType = this.SCORING_WEIGHTS.CONTEXT[
      `${factors.deviceType}Device` as keyof typeof this.SCORING_WEIGHTS.CONTEXT
    ] || 0;
    
    // Calculate total score
    const totalScore = Math.min(
      Object.values(breakdown).reduce((sum, score) => sum + score, 0),
      100
    );
    
    // Determine quality level
    let qualityLevel: 'high' | 'medium' | 'low';
    if (totalScore >= 80) qualityLevel = 'high';
    else if (totalScore >= 50) qualityLevel = 'medium';
    else qualityLevel = 'low';
    
    // Generate recommendations
    const recommendations = this.generateRecommendations(factors, breakdown);
    
    return {
      totalScore: Math.round(totalScore),
      breakdown,
      qualityLevel,
      recommendations
    };
  }

  private static scoreEmailDomain(emailDomain: string): number {
    // Business domains
    const businessPatterns = [
      /\.(com|corp|inc|llc|ltd|co)$/,
      /company\./,
      /enterprise\./,
      /business\./
    ];
    
    // Education domains
    if (emailDomain.endsWith('.edu')) {
      return this.SCORING_WEIGHTS.EMAIL_DOMAIN.education;
    }
    
    // Government domains
    if (emailDomain.endsWith('.gov')) {
      return this.SCORING_WEIGHTS.EMAIL_DOMAIN.government;
    }
    
    // Nonprofit domains
    if (emailDomain.endsWith('.org')) {
      return this.SCORING_WEIGHTS.EMAIL_DOMAIN.nonprofit;
    }
    
    // Personal email providers
    const personalProviders = [
      'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com',
      'icloud.com', 'aol.com', 'protonmail.com', 'tutanota.com'
    ];
    
    if (personalProviders.includes(emailDomain)) {
      return this.SCORING_WEIGHTS.EMAIL_DOMAIN.personal;
    }
    
    // Business email patterns
    if (businessPatterns.some(pattern => pattern.test(emailDomain))) {
      return this.SCORING_WEIGHTS.EMAIL_DOMAIN.business;
    }
    
    // Unknown domain
    return this.SCORING_WEIGHTS.EMAIL_DOMAIN.unknown;
  }

  private static generateRecommendations(
    factors: LeadScoringFactors, 
    breakdown: Record<string, number>
  ): string[] {
    const recommendations: string[] = [];
    
    // High-value lead recommendations
    if (breakdown.emailDomain >= this.SCORING_WEIGHTS.EMAIL_DOMAIN.business) {
      recommendations.push('High-value business lead - prioritize immediate response');
    }
    
    if (factors.isReturnVisitor) {
      recommendations.push('Returning visitor - reference previous conversations');
    }
    
    if (factors.messageCount > 5) {
      recommendations.push('Highly engaged - likely ready to convert');
    }
    
    // Improvement recommendations
    if (factors.sessionDuration < 60) {
      recommendations.push('Short session - ensure quick, helpful responses');
    }
    
    if (factors.referrerType === 'search') {
      recommendations.push('Found via search - address their specific query first');
    }
    
    if (factors.deviceType === 'mobile') {
      recommendations.push('Mobile user - keep responses concise and actionable');
    }
    
    return recommendations;
  }
}
```

### Lead Management Interface

```tsx
// apps/dashboard/src/components/leads/LeadManagement.tsx
import React, { useState, useEffect } from 'react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { LeadScoringService } from '../../services/lead-scoring';
import { Visitor } from '../../types/visitor';

interface LeadManagementProps {
  visitors: Visitor[];
  onVisitorSelect: (visitor: Visitor) => void;
}

export function LeadManagement({ visitors, onVisitorSelect }: LeadManagementProps) {
  const [sortBy, setSortBy] = useState<'score' | 'date' | 'engagement'>('score');
  const [filterBy, setFilterBy] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [sortedVisitors, setSortedVisitors] = useState<Visitor[]>([]);

  useEffect(() => {
    let filtered = [...visitors];

    // Apply filters
    if (filterBy !== 'all') {
      filtered = filtered.filter(visitor => {
        const score = LeadScoringService.calculateLeadScore({
          emailDomain: visitor.email.split('@')[1],
          isReturnVisitor: visitor.session_count > 1,
          messageCount: visitor.total_messages,
          sessionDuration: visitor.avg_session_duration || 0,
          pageViews: visitor.metadata?.page_views || 1,
          referrerType: visitor.metadata?.referrer_type || 'direct',
          timeOnSite: visitor.metadata?.time_on_site || 0,
          deviceType: visitor.metadata?.device_type || 'desktop'
        });
        
        return score.qualityLevel === filterBy;
      });
    }

    // Apply sorting
    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'score':
          const scoreA = LeadScoringService.calculateLeadScore({
            emailDomain: a.email.split('@')[1],
            isReturnVisitor: a.session_count > 1,
            messageCount: a.total_messages,
            sessionDuration: a.avg_session_duration || 0,
            pageViews: a.metadata?.page_views || 1,
            referrerType: a.metadata?.referrer_type || 'direct',
            timeOnSite: a.metadata?.time_on_site || 0,
            deviceType: a.metadata?.device_type || 'desktop'
          }).totalScore;
          
          const scoreB = LeadScoringService.calculateLeadScore({
            emailDomain: b.email.split('@')[1],
            isReturnVisitor: b.session_count > 1,
            messageCount: b.total_messages,
            sessionDuration: b.avg_session_duration || 0,
            pageViews: b.metadata?.page_views || 1,
            referrerType: b.metadata?.referrer_type || 'direct',
            timeOnSite: b.metadata?.time_on_site || 0,
            deviceType: b.metadata?.device_type || 'desktop'
          }).totalScore;
          
          return scoreB - scoreA;
          
        case 'date':
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
          
        case 'engagement':
          return b.total_messages - a.total_messages;
          
        default:
          return 0;
      }
    });

    setSortedVisitors(filtered);
  }, [visitors, sortBy, filterBy]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lead Management</CardTitle>
        
        {/* Controls */}
        <div className="flex gap-4">
          <div className="flex gap-2">
            <Button
              variant={sortBy === 'score' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setSortBy('score')}
            >
              Score
            </Button>
            <Button
              variant={sortBy === 'date' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setSortBy('date')}
            >
              Recent
            </Button>
            <Button
              variant={sortBy === 'engagement' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setSortBy('engagement')}
            >
              Engagement
            </Button>
          </div>
          
          <div className="flex gap-2">
            <Button
              variant={filterBy === 'all' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilterBy('all')}
            >
              All
            </Button>
            <Button
              variant={filterBy === 'high' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilterBy('high')}
            >
              High
            </Button>
            <Button
              variant={filterBy === 'medium' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilterBy('medium')}
            >
              Medium
            </Button>
            <Button
              variant={filterBy === 'low' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilterBy('low')}
            >
              Low
            </Button>
          </div>
        </div>
      </CardHeader>
      
      <CardContent>
        <div className="space-y-3">
          {sortedVisitors.map(visitor => (
            <LeadCard
              key={visitor.id}
              visitor={visitor}
              onClick={() => onVisitorSelect(visitor)}
            />
          ))}
          
          {sortedVisitors.length === 0 && (
            <div className="text-center py-8 text-gray-500">
              No visitors match the current filters
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function LeadCard({ visitor, onClick }: { visitor: Visitor; onClick: () => void }) {
  const scoring = LeadScoringService.calculateLeadScore({
    emailDomain: visitor.email.split('@')[1],
    isReturnVisitor: visitor.session_count > 1,
    messageCount: visitor.total_messages,
    sessionDuration: visitor.avg_session_duration || 0,
    pageViews: visitor.metadata?.page_views || 1,
    referrerType: visitor.metadata?.referrer_type || 'direct',
    timeOnSite: visitor.metadata?.time_on_site || 0,
    deviceType: visitor.metadata?.device_type || 'desktop'
  });

  const getScoreColor = (level: string) => {
    switch (level) {
      case 'high': return 'bg-green-100 text-green-800';
      case 'medium': return 'bg-yellow-100 text-yellow-800';
      case 'low': return 'bg-gray-100 text-gray-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <div
      className="p-3 border rounded-lg cursor-pointer hover:bg-gray-50 transition-colors"
      onClick={onClick}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="font-medium">{visitor.name}</span>
          {visitor.session_count > 1 && (
            <Badge variant="secondary" className="text-xs">
              Returning
            </Badge>
          )}
        </div>
        
        <Badge className={`text-xs ${getScoreColor(scoring.qualityLevel)}`}>
          {scoring.totalScore}/100
        </Badge>
      </div>
      
      <div className="text-sm text-gray-600 mb-2">
        {visitor.email}
      </div>
      
      <div className="flex items-center justify-between text-xs text-gray-500">
        <span>{visitor.session_count} sessions • {visitor.total_messages} messages</span>
        <span>{formatRelativeTime(visitor.created_at)}</span>
      </div>
      
      {scoring.recommendations.length > 0 && (
        <div className="mt-2 text-xs text-blue-600">
          {scoring.recommendations[0]}
        </div>
      )}
    </div>
  );
}
```

## Real-time Updates

### WebSocket Integration

```typescript
// apps/dashboard/src/hooks/useRealtimeVisitors.ts
import { useEffect, useCallback } from 'react';
import { useVisitorStore } from '../store/visitor-store';
import { supabase } from '../lib/supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';

export function useRealtimeVisitors(websiteId: string) {
  const { updateVisitor, fetchVisitorInfo } = useVisitorStore();

  const handleVisitorUpdate = useCallback((payload: any) => {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    
    switch (eventType) {
      case 'INSERT':
        // New visitor registered
        console.log('New visitor registered:', newRecord);
        
        // Show notification
        if (registrationConfig.notifications.newRegistration) {
          showNotification({
            title: 'New Visitor Registered',
            message: `${newRecord.name} just started a chat`,
            type: 'info'
          });
        }
        
        // Refresh visitor data
        fetchVisitorInfo(newRecord.id);
        break;
        
      case 'UPDATE':
        // Visitor information updated
        console.log('Visitor updated:', newRecord);
        
        // Check if it's a returning visitor
        if (oldRecord.session_count !== newRecord.session_count) {
          if (registrationConfig.notifications.returnVisitor) {
            showNotification({
              title: 'Returning Visitor',
              message: `${newRecord.name} has returned for another chat`,
              type: 'info'
            });
          }
        }
        
        updateVisitor(newRecord);
        break;
    }
  }, [updateVisitor, fetchVisitorInfo]);

  const handleSessionUpdate = useCallback((payload: any) => {
    const { eventType, new: newRecord } = payload;
    
    if (eventType === 'INSERT' && newRecord.visitor_uuid) {
      // New session with visitor - refresh visitor data
      fetchVisitorInfo(newRecord.visitor_uuid);
    }
  }, [fetchVisitorInfo]);

  useEffect(() => {
    let visitorChannel: RealtimeChannel;
    let sessionChannel: RealtimeChannel;

    const subscribeToUpdates = async () => {
      // Subscribe to visitor updates
      visitorChannel = supabase
        .channel('visitor-updates')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'visitors'
          },
          handleVisitorUpdate
        )
        .subscribe((status) => {
          console.log('Visitor subscription status:', status);
        });

      // Subscribe to session updates that might affect visitor data
      sessionChannel = supabase
        .channel('session-updates')
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'chat_sessions',
            filter: `website_id=eq.${websiteId}`
          },
          handleSessionUpdate
        )
        .subscribe((status) => {
          console.log('Session subscription status:', status);
        });
    };

    subscribeToUpdates();

    return () => {
      if (visitorChannel) {
        visitorChannel.unsubscribe();
      }
      if (sessionChannel) {
        sessionChannel.unsubscribe();
      }
    };
  }, [websiteId, handleVisitorUpdate, handleSessionUpdate]);
}

// Notification service
interface NotificationOptions {
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  duration?: number;
}

function showNotification(options: NotificationOptions) {
  const { title, message, type, duration = 5000 } = options;

  // Show in-app notification
  const notificationElement = document.createElement('div');
  notificationElement.className = `
    fixed top-4 right-4 max-w-sm bg-white border rounded-lg shadow-lg p-4 z-50
    transition-all duration-300 transform translate-x-0
  `;
  
  notificationElement.innerHTML = `
    <div class="flex items-start gap-3">
      <div class="flex-shrink-0">
        ${getNotificationIcon(type)}
      </div>
      <div class="flex-1 min-w-0">
        <div class="text-sm font-medium text-gray-900">${title}</div>
        <div class="text-sm text-gray-500 mt-1">${message}</div>
      </div>
    </div>
  `;
  
  document.body.appendChild(notificationElement);
  
  // Auto-remove after duration
  setTimeout(() => {
    notificationElement.style.transform = 'translateX(full)';
    setTimeout(() => {
      if (notificationElement.parentNode) {
        notificationElement.parentNode.removeChild(notificationElement);
      }
    }, 300);
  }, duration);

  // Show desktop notification if permitted
  if (registrationConfig.notifications.showDesktopNotifications && 'Notification' in window) {
    if (Notification.permission === 'granted') {
      new Notification(title, {
        body: message,
        icon: '/livespark-icon.png'
      });
    }
  }

  // Play sound notification
  if (registrationConfig.notifications.playSound) {
    const audio = new Audio('/notification-sound.mp3');
    audio.play().catch(console.warn);
  }
}

function getNotificationIcon(type: string): string {
  switch (type) {
    case 'success':
      return '<svg class="h-5 w-5 text-green-500" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd"></path></svg>';
    case 'warning':
      return '<svg class="h-5 w-5 text-yellow-500" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd"></path></svg>';
    case 'error':
      return '<svg class="h-5 w-5 text-red-500" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd"></path></svg>';
    default:
      return '<svg class="h-5 w-5 text-blue-500" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd"></path></svg>';
  }
}
```

## Troubleshooting

### Common Dashboard Issues

#### Visitor Information Not Loading

```typescript
// Debug visitor data loading
export function debugVisitorData(visitorId: string) {
  console.log('Debugging visitor data for ID:', visitorId);
  
  // Check database connection
  supabase
    .from('visitors')
    .select('count', { count: 'exact' })
    .then(({ data, error, count }) => {
      if (error) {
        console.error('❌ Database connection failed:', error);
      } else {
        console.log('✅ Database connected, total visitors:', count);
      }
    });

  // Check RLS policies
  supabase
    .from('visitors')
    .select('*')
    .eq('id', visitorId)
    .then(({ data, error }) => {
      if (error) {
        console.error('❌ RLS policy error:', error);
        console.log('Make sure agent has permission to view this visitor');
      } else if (data?.length === 0) {
        console.warn('⚠️ Visitor not found or no access');
      } else {
        console.log('✅ Visitor data loaded:', data[0]);
      }
    });

  // Check current user permissions
  supabase.auth.getUser().then(({ data: { user }, error }) => {
    if (error) {
      console.error('❌ Auth error:', error);
    } else if (user) {
      console.log('✅ Current user:', user.id);
      
      // Check agent profile
      supabase
        .from('agent_profiles')
        .select('*')
        .eq('user_id', user.id)
        .single()
        .then(({ data, error }) => {
          if (error) {
            console.error('❌ Agent profile error:', error);
          } else {
            console.log('✅ Agent profile:', data);
            console.log('Permissions:', data.permissions);
          }
        });
    }
  });
}
```

#### Real-time Updates Not Working

```typescript
// Debug real-time connections
export function debugRealtime() {
  console.log('Debugging real-time connection...');
  
  // Check WebSocket connection
  const client = supabase.realtime;
  console.log('Realtime client status:', client.channels);
  
  // Test connection
  const testChannel = supabase
    .channel('debug-test')
    .on('system', {}, (payload) => {
      console.log('System event:', payload);
    })
    .subscribe((status) => {
      console.log('Test channel status:', status);
      
      if (status === 'SUBSCRIBED') {
        console.log('✅ Real-time connection working');
        testChannel.unsubscribe();
      } else if (status === 'CHANNEL_ERROR') {
        console.error('❌ Real-time connection failed');
      }
    });

  // Check for network issues
  if (!navigator.onLine) {
    console.warn('⚠️ Browser is offline');
  }

  // Check WebSocket support
  if (!window.WebSocket) {
    console.error('❌ WebSocket not supported in this browser');
  } else {
    console.log('✅ WebSocket supported');
  }
}
```

#### Performance Issues

```typescript
// Monitor dashboard performance
export function monitorDashboardPerformance() {
  // Memory usage monitoring
  if (performance.memory) {
    const logMemoryUsage = () => {
      const memory = performance.memory;
      console.log('Memory usage:', {
        used: `${(memory.usedJSHeapSize / 1048576).toFixed(2)}MB`,
        allocated: `${(memory.totalJSHeapSize / 1048576).toFixed(2)}MB`,
        limit: `${(memory.jsHeapSizeLimit / 1048576).toFixed(2)}MB`
      });
    };

    setInterval(logMemoryUsage, 30000); // Every 30 seconds
  }

  // Real-time connection monitoring
  let connectionDropped = 0;
  const monitorConnection = () => {
    const channel = supabase.channel('connection-monitor');
    
    channel.on('system', {}, (payload) => {
      if (payload.status === 'offline') {
        connectionDropped++;
        console.warn(`Connection dropped ${connectionDropped} times`);
      }
    });

    channel.subscribe();
  };

  monitorConnection();

  // Component render monitoring
  if (window.React && window.React.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED) {
    console.log('React DevTools available for performance profiling');
  }
}
```

---

*Last Updated: August 14, 2025*  
*Version: 2.0*  
*Lead Qualification: Fully Integrated*