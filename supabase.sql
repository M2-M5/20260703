-- Run this in your Supabase project's SQL Editor
-- ============================================

-- 1. Logs table
CREATE TABLE logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own logs"
  ON logs FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own logs"
  ON logs FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own logs"
  ON logs FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own logs"
  ON logs FOR DELETE
  USING (auth.uid() = user_id);

-- 2. Log transitions (audit trail)
CREATE TABLE log_transitions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  log_id UUID,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('add', 'update', 'delete')),
  previous_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_log_transitions_log_id ON log_transitions(log_id);
CREATE INDEX idx_log_transitions_user_id ON log_transitions(user_id);

ALTER TABLE log_transitions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own transitions"
  ON log_transitions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can create transitions"
  ON log_transitions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- 3. Auto-update updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON logs
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();
