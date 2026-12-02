export type AgentStatus = 'online' | 'away' | 'offline';

export interface AgentProfile {
  id: string;
  user_id: string;
  display_name: string;
  avatar_url?: string | null;
  status: AgentStatus;
  max_concurrent_chats: number;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  email: string;
  created_at: string;
  updated_at: string;
  profile?: AgentProfile;
}

export interface UpdateProfileRequest {
  display_name?: string;
  avatar_url?: string;
  status?: AgentStatus;
  max_concurrent_chats?: number;
}