-- ============================================================================
-- Attune: Neon Serverless PostgreSQL Schema + Row-Level Security (RLS)
-- Enforces the Non-Negotiable Hard Memory Firewall at the PostgreSQL Engine Level
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- Helper function to retrieve active authenticated user inside a transaction
-- Callers MUST execute: SELECT set_config('app.current_user_id', $1, true);
CREATE OR REPLACE FUNCTION attune_current_user_id() RETURNS text AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '');
$$ LANGUAGE sql STABLE;

-- 1. Independent Personal Accounts
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  coaching_directness INT NOT NULL DEFAULT 3 CHECK (coaching_directness BETWEEN 1 AND 5),
  intake_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Couple Links (Revocable 1-Tap Unlinking)
CREATE TABLE IF NOT EXISTS couple_links (
  id TEXT PRIMARY KEY,
  partner_a_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  partner_b_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  invite_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'ACTIVE', 'UNLINKED')) DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unlinked_at TIMESTAMPTZ
);

-- 3. Tier 1 — Private Coaching Vault Items (STRICTLY CONFIDENTIAL)
CREATE TABLE IF NOT EXISTS private_vault_items (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (
    category IN ('ATTACHMENT', 'TRIGGER', 'STRENGTH', 'BLIND_SPOT', 'COACH_NOTE', 'OVERRIDDEN_TRAIT')
  ),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  confidence_weight NUMERIC(4, 3) NOT NULL DEFAULT 0.850 CHECK (confidence_weight >= 0 AND confidence_weight <= 1),
  last_reinforced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_by_user BOOLEAN NOT NULL DEFAULT FALSE
);

-- 4. Tier 2 — Shared "How to Work With Me" Manual Cards
CREATE TABLE IF NOT EXISTS shared_manual_cards (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  couple_id TEXT REFERENCES couple_links(id) ON DELETE SET NULL,
  card_type TEXT NOT NULL CHECK (
    card_type IN ('STRENGTHS_UNDER_STRESS', 'HARD_CONVERSATIONS', 'REACTIVITY_TRANSLATION', 'BEST_REPAIR')
  ),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  approved_by_owner BOOLEAN NOT NULL DEFAULT FALSE
);

-- 5. Partner Gentle Observation Proposals
CREATE TABLE IF NOT EXISTS partner_profile_proposals (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couple_links(id) ON DELETE CASCADE,
  proposer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  proposed_observation TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'DECLINED')) DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Conflict Mediation Threads (with pgvector theme embeddings for Perpetual IBCT auto-detection)
CREATE TABLE IF NOT EXISTS conflict_threads (
  id TEXT PRIMARY KEY,
  couple_id TEXT REFERENCES couple_links(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  topic_tags TEXT[] NOT NULL DEFAULT '{}',
  theme_embedding vector(768),
  is_perpetual_ibct_mode BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL CHECK (
    status IN (
      'INTAKE',
      'EMPATHY_GATE',
      'DIALOGUE',
      'SOLUTIONS',
      'RESOLVED_ASYNC',
      'BRIDGED_OFFLINE',
      'PAUSED_INDIVIDUAL'
    )
  ) DEFAULT 'INTAKE',
  closure_artifact JSONB,
  followup_due_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Raw Private Vents (HARD FIREWALL: NEVER READABLE BY PARTNER)
CREATE TABLE IF NOT EXISTS raw_private_vents (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES conflict_threads(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  input_modality TEXT NOT NULL CHECK (input_modality IN ('VOICE', 'TEXT', 'CHIPS')),
  arousal_level INT NOT NULL CHECK (arousal_level BETWEEN 1 AND 10),
  raw_transcript TEXT NOT NULL,
  safety_regime TEXT NOT NULL CHECK (safety_regime IN ('GREEN', 'AMBER', 'RED')),
  private_coaching_feedback JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Curated Shared Turns (Visible to linked partner ONLY after explicit author sign-off)
CREATE TABLE IF NOT EXISTS curated_shared_turns (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES conflict_threads(id) ON DELETE CASCADE,
  couple_id TEXT REFERENCES couple_links(id) ON DELETE SET NULL,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  turn_number INT NOT NULL,
  layered_summary JSONB NOT NULL,
  requires_empathy_gate BOOLEAN NOT NULL DEFAULT TRUE,
  empathy_reflection_by_partner TEXT,
  empathy_verified BOOLEAN NOT NULL DEFAULT FALSE,
  author_approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Shared Mediator Dual Insights (Reads ONLY signed curated_shared_turns + approved manual cards)
CREATE TABLE IF NOT EXISTS shared_mediator_insights (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL UNIQUE REFERENCES conflict_threads(id) ON DELETE CASCADE,
  couple_id TEXT REFERENCES couple_links(id) ON DELETE SET NULL,
  issue_insight TEXT NOT NULL,
  process_insight TEXT NOT NULL,
  suggested_paths JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Calm-Week Positive Rituals (Pulse, Appreciation Wall, Curiosity Cards)
CREATE TABLE IF NOT EXISTS positive_rituals (
  id TEXT PRIMARY KEY,
  couple_id TEXT REFERENCES couple_links(id) ON DELETE SET NULL,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ritual_type TEXT NOT NULL CHECK (ritual_type IN ('PULSE', 'APPRECIATION', 'CURIOSITY')),
  payload JSONB NOT NULL,
  shared_with_partner BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_vault_owner ON private_vault_items(owner_id);
CREATE INDEX IF NOT EXISTS idx_manual_owner ON shared_manual_cards(owner_id);
CREATE INDEX IF NOT EXISTS idx_raw_vents_owner_thread ON raw_private_vents(owner_id, thread_id);
CREATE INDEX IF NOT EXISTS idx_shared_turns_thread ON curated_shared_turns(thread_id, turn_number);
CREATE INDEX IF NOT EXISTS idx_threads_couple ON conflict_threads(couple_id);
CREATE INDEX IF NOT EXISTS idx_rituals_couple ON positive_rituals(couple_id, ritual_type);

-- ============================================================================
-- STRICT POSTGRESQL ROW-LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

ALTER TABLE private_vault_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE private_vault_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vault_owner_isolation ON private_vault_items;
CREATE POLICY vault_owner_isolation ON private_vault_items
  USING (owner_id = attune_current_user_id())
  WITH CHECK (owner_id = attune_current_user_id());

ALTER TABLE raw_private_vents ENABLE ROW LEVEL SECURITY;
ALTER TABLE raw_private_vents FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS raw_vents_owner_only ON raw_private_vents;
CREATE POLICY raw_vents_owner_only ON raw_private_vents
  USING (owner_id = attune_current_user_id())
  WITH CHECK (owner_id = attune_current_user_id());

ALTER TABLE shared_manual_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE shared_manual_cards FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS manual_owner_full_access ON shared_manual_cards;
CREATE POLICY manual_owner_full_access ON shared_manual_cards
  USING (owner_id = attune_current_user_id())
  WITH CHECK (owner_id = attune_current_user_id());

DROP POLICY IF EXISTS manual_partner_approved_select ON shared_manual_cards;
CREATE POLICY manual_partner_approved_select ON shared_manual_cards
  FOR SELECT
  USING (
    approved_by_owner = TRUE
    AND EXISTS (
      SELECT 1 FROM couple_links cl
      WHERE cl.id = shared_manual_cards.couple_id
        AND cl.status = 'ACTIVE'
        AND (
          (cl.partner_a_id = shared_manual_cards.owner_id AND cl.partner_b_id = attune_current_user_id())
          OR (cl.partner_b_id = shared_manual_cards.owner_id AND cl.partner_a_id = attune_current_user_id())
        )
    )
  );

ALTER TABLE partner_profile_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE partner_profile_proposals FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS proposals_recipient_full_control ON partner_profile_proposals;
CREATE POLICY proposals_recipient_full_control ON partner_profile_proposals
  USING (recipient_id = attune_current_user_id())
  WITH CHECK (recipient_id = attune_current_user_id());

DROP POLICY IF EXISTS proposals_proposer_insert ON partner_profile_proposals;
CREATE POLICY proposals_proposer_insert ON partner_profile_proposals
  FOR INSERT
  WITH CHECK (proposer_id = attune_current_user_id());

DROP POLICY IF EXISTS proposals_proposer_select_pending ON partner_profile_proposals;
CREATE POLICY proposals_proposer_select_pending ON partner_profile_proposals
  FOR SELECT
  USING (proposer_id = attune_current_user_id());

ALTER TABLE curated_shared_turns ENABLE ROW LEVEL SECURITY;
ALTER TABLE curated_shared_turns FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shared_turns_author_full ON curated_shared_turns;
CREATE POLICY shared_turns_author_full ON curated_shared_turns
  USING (author_id = attune_current_user_id())
  WITH CHECK (author_id = attune_current_user_id());

DROP POLICY IF EXISTS shared_turns_partner_approved_select ON curated_shared_turns;
CREATE POLICY shared_turns_partner_approved_select ON curated_shared_turns
  FOR SELECT
  USING (
    author_approved_at IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM couple_links cl
      WHERE cl.id = curated_shared_turns.couple_id
        AND cl.status = 'ACTIVE'
        AND (
          (cl.partner_a_id = attune_current_user_id())
          OR (cl.partner_b_id = attune_current_user_id())
        )
    )
  );

DROP POLICY IF EXISTS shared_turns_partner_empathy_update ON curated_shared_turns;
CREATE POLICY shared_turns_partner_empathy_update ON curated_shared_turns
  FOR UPDATE
  USING (
    author_approved_at IS NOT NULL
    AND author_id <> attune_current_user_id()
    AND EXISTS (
      SELECT 1 FROM couple_links cl
      WHERE cl.id = curated_shared_turns.couple_id
        AND cl.status = 'ACTIVE'
        AND (cl.partner_a_id = attune_current_user_id() OR cl.partner_b_id = attune_current_user_id())
    )
  );

ALTER TABLE conflict_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE conflict_threads FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS threads_participant_access ON conflict_threads;
CREATE POLICY threads_participant_access ON conflict_threads
  USING (
    created_by = attune_current_user_id()
    OR EXISTS (
      SELECT 1 FROM couple_links cl
      WHERE cl.id = conflict_threads.couple_id
        AND cl.status = 'ACTIVE'
        AND (cl.partner_a_id = attune_current_user_id() OR cl.partner_b_id = attune_current_user_id())
    )
  )
  WITH CHECK (
    created_by = attune_current_user_id()
    OR EXISTS (
      SELECT 1 FROM couple_links cl
      WHERE cl.id = conflict_threads.couple_id
        AND cl.status = 'ACTIVE'
        AND (cl.partner_a_id = attune_current_user_id() OR cl.partner_b_id = attune_current_user_id())
    )
  );

ALTER TABLE shared_mediator_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE shared_mediator_insights FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS insights_participant_access ON shared_mediator_insights;
CREATE POLICY insights_participant_access ON shared_mediator_insights
  USING (
    EXISTS (
      SELECT 1 FROM conflict_threads ct
      WHERE ct.id = shared_mediator_insights.thread_id
        AND (
          ct.created_by = attune_current_user_id()
          OR EXISTS (
            SELECT 1 FROM couple_links cl
            WHERE cl.id = ct.couple_id
              AND cl.status = 'ACTIVE'
              AND (cl.partner_a_id = attune_current_user_id() OR cl.partner_b_id = attune_current_user_id())
          )
        )
    )
  );

ALTER TABLE positive_rituals ENABLE ROW LEVEL SECURITY;
ALTER TABLE positive_rituals FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rituals_owner_and_active_partner ON positive_rituals;
CREATE POLICY rituals_owner_and_active_partner ON positive_rituals
  USING (
    author_id = attune_current_user_id()
    OR (
      shared_with_partner = TRUE
      AND EXISTS (
        SELECT 1 FROM couple_links cl
        WHERE cl.id = positive_rituals.couple_id
          AND cl.status = 'ACTIVE'
          AND (cl.partner_a_id = attune_current_user_id() OR cl.partner_b_id = attune_current_user_id())
      )
    )
  )
  WITH CHECK (author_id = attune_current_user_id());
