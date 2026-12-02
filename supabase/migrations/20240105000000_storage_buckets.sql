-- Storage buckets configuration for LiveSpark
-- Handles avatar uploads and file attachments

-- Create storage buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES 
    ('avatars', 'avatars', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
    ('attachments', 'attachments', false, 10485760, ARRAY[
        'image/jpeg', 'image/png', 'image/webp', 'image/gif',
        'application/pdf', 'text/plain', 'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]);

-- Storage policies for avatars bucket (public read, authenticated write)
CREATE POLICY "Public can view avatars" ON storage.objects
    FOR SELECT USING (bucket_id = 'avatars');

CREATE POLICY "Authenticated users can upload avatars" ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id = 'avatars' 
        AND auth.uid()::text = (storage.foldername(name))[1]
        AND (storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp', 'gif')
    );

CREATE POLICY "Users can update their own avatars" ON storage.objects
    FOR UPDATE USING (
        bucket_id = 'avatars' 
        AND auth.uid()::text = (storage.foldername(name))[1]
    );

CREATE POLICY "Users can delete their own avatars" ON storage.objects
    FOR DELETE USING (
        bucket_id = 'avatars' 
        AND auth.uid()::text = (storage.foldername(name))[1]
    );

-- Storage policies for attachments bucket (private)
CREATE POLICY "Users can view attachments for their sessions" ON storage.objects
    FOR SELECT USING (
        bucket_id = 'attachments' 
        AND (
            -- Website owners can view attachments for their websites
            EXISTS (
                SELECT 1 FROM public.chat_sessions cs
                JOIN public.websites w ON cs.website_id = w.id
                WHERE w.owner_id = auth.uid()
                    AND (storage.foldername(name))[2] = cs.id::text
            )
            OR
            -- Agents can view attachments for their assigned sessions
            EXISTS (
                SELECT 1 FROM public.chat_sessions cs
                WHERE cs.agent_id = auth.uid()
                    AND (storage.foldername(name))[2] = cs.id::text
            )
        )
    );

CREATE POLICY "Users can upload attachments to active sessions" ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id = 'attachments'
        AND EXISTS (
            SELECT 1 FROM public.chat_sessions cs
            JOIN public.websites w ON cs.website_id = w.id
            WHERE (
                w.owner_id = auth.uid() OR 
                cs.agent_id = auth.uid()
            )
            AND (storage.foldername(name))[2] = cs.id::text
            AND cs.status IN ('waiting', 'active')
        )
    );

-- Function to generate secure attachment URLs
CREATE OR REPLACE FUNCTION get_attachment_url(
    p_session_id UUID,
    p_filename TEXT
)
RETURNS TEXT AS $$
DECLARE
    session_record public.chat_sessions;
    file_path TEXT;
BEGIN
    -- Verify user has access to this session
    SELECT * INTO session_record 
    FROM public.chat_sessions cs
    JOIN public.websites w ON cs.website_id = w.id
    WHERE cs.id = p_session_id
        AND (w.owner_id = auth.uid() OR cs.agent_id = auth.uid());
    
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    
    file_path := 'attachments/' || auth.uid()::text || '/' || p_session_id::text || '/' || p_filename;
    
    RETURN file_path;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to cleanup old temporary files (run daily)
CREATE OR REPLACE FUNCTION cleanup_old_attachments()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER := 0;
    file_record RECORD;
BEGIN
    -- Delete attachments from sessions older than 90 days and closed
    FOR file_record IN 
        SELECT DISTINCT s.name as file_path
        FROM storage.objects s
        WHERE s.bucket_id = 'attachments'
            AND s.created_at < NOW() - INTERVAL '90 days'
            AND EXISTS (
                SELECT 1 FROM public.chat_sessions cs
                WHERE cs.id = ((storage.foldername(s.name))[2])::uuid
                    AND cs.status = 'closed'
                    AND cs.ended_at < NOW() - INTERVAL '90 days'
            )
    LOOP
        DELETE FROM storage.objects 
        WHERE bucket_id = 'attachments' AND name = file_record.file_path;
        deleted_count := deleted_count + 1;
    END LOOP;
    
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- Function to validate file uploads
CREATE OR REPLACE FUNCTION validate_file_upload()
RETURNS TRIGGER AS $$
BEGIN
    -- Validate file size based on bucket
    IF NEW.bucket_id = 'avatars' AND NEW.metadata->>'size'::bigint > 2097152 THEN
        RAISE EXCEPTION 'Avatar file size exceeds 2MB limit';
    END IF;
    
    IF NEW.bucket_id = 'attachments' AND NEW.metadata->>'size'::bigint > 10485760 THEN
        RAISE EXCEPTION 'Attachment file size exceeds 10MB limit';
    END IF;
    
    -- Validate file extensions
    IF NEW.bucket_id = 'avatars' AND (storage.extension(NEW.name)) NOT IN ('jpg', 'jpeg', 'png', 'webp', 'gif') THEN
        RAISE EXCEPTION 'Invalid file type for avatar. Allowed: jpg, jpeg, png, webp, gif';
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for file validation
CREATE TRIGGER validate_file_upload_trigger
    BEFORE INSERT ON storage.objects
    FOR EACH ROW
    EXECUTE FUNCTION validate_file_upload();

-- Create table to track file uploads and metadata
CREATE TABLE public.file_uploads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    file_size BIGINT NOT NULL,
    mime_type TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    bucket_name TEXT NOT NULL,
    upload_status TEXT DEFAULT 'pending' CHECK (upload_status IN ('pending', 'completed', 'failed')),
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

-- Create indexes for file uploads
CREATE INDEX idx_file_uploads_session ON public.file_uploads(session_id);
CREATE INDEX idx_file_uploads_user ON public.file_uploads(user_id);
CREATE INDEX idx_file_uploads_status ON public.file_uploads(upload_status);

-- Enable RLS on file uploads
ALTER TABLE public.file_uploads ENABLE ROW LEVEL SECURITY;

-- RLS Policies for file_uploads
CREATE POLICY "Users can view their file uploads" ON public.file_uploads
    FOR SELECT USING (
        auth.uid() = user_id OR
        session_id IN (
            SELECT cs.id FROM public.chat_sessions cs
            JOIN public.websites w ON cs.website_id = w.id
            WHERE w.owner_id = auth.uid() OR cs.agent_id = auth.uid()
        )
    );

CREATE POLICY "Users can insert file uploads for their sessions" ON public.file_uploads
    FOR INSERT WITH CHECK (
        auth.uid() = user_id AND
        (session_id IS NULL OR session_id IN (
            SELECT cs.id FROM public.chat_sessions cs
            JOIN public.websites w ON cs.website_id = w.id
            WHERE w.owner_id = auth.uid() OR cs.agent_id = auth.uid()
        ))
    );

CREATE POLICY "Users can update their file uploads" ON public.file_uploads
    FOR UPDATE USING (auth.uid() = user_id);