import { Pool } from '@neondatabase/serverless';
import type {
  AttuneDatabaseState,
  ConflictThread,
  CoupleLink,
  CuratedSharedTurn,
  PartnerProfileProposal,
  PositiveRitual,
  PrivateVaultItem,
  RawPrivateVent,
  SharedManualCard,
  SharedMediatorInsight,
  UserProfile,
} from '../src/types/attune';
import type { ScopedViewerSnapshot } from '../src/storage/StorageRepository';

/**
 * NeonPostgresRepository:
 * Server-side adapter for Neon Serverless PostgreSQL (@neondatabase/serverless).
 * Activates automatically when process.env.DATABASE_URL is configured.
 * Every user-scoped read/write executes inside a transaction setting:
 *   SELECT set_config('app.current_user_id', $1, true)
 * so PostgreSQL Row-Level Security enforces the Hard Memory Firewall at the DB engine level.
 */
export class NeonPostgresRepository {
  readonly adapterName = 'NeonPostgresRepository' as const;
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
  }

  private async withUserTransaction<T>(
    currentUserId: string,
    fn: (query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>) => Promise<T>
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // Parameterized local setting ensures PostgreSQL RLS policies evaluate against currentUserId
      await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [
        currentUserId,
      ]);
      const result = await fn((sql, params) =>
        client.query(sql, params) as Promise<{ rows: Record<string, unknown>[] }>
      );
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getScopedSnapshot(viewerUserId: string): Promise<ScopedViewerSnapshot> {
    return this.withUserTransaction(viewerUserId, async (q) => {
      const userRes = await q(
        `SELECT id, display_name, coaching_directness, intake_completed, created_at
         FROM users WHERE id = $1`,
        [viewerUserId]
      );
      const userRow = userRes.rows[0];
      const viewer: UserProfile = userRow
        ? {
            id: String(userRow.id),
            displayName: String(userRow.display_name),
            coachingDirectness: Number(userRow.coaching_directness),
            intakeCompleted: Boolean(userRow.intake_completed),
            createdAt: new Date(String(userRow.created_at)).toISOString(),
          }
        : {
            id: viewerUserId,
            displayName: 'Partner',
            coachingDirectness: 3,
            intakeCompleted: false,
            createdAt: new Date().toISOString(),
          };

      const linkRes = await q(
        `SELECT id, partner_a_id, partner_b_id, invite_code, status, created_at, unlinked_at
         FROM couple_links
         WHERE partner_a_id = $1 OR partner_b_id = $1
         ORDER BY (status = 'ACTIVE') DESC, created_at DESC
         LIMIT 1`,
        [viewerUserId]
      );
      const linkRow = linkRes.rows[0];
      const coupleLink: CoupleLink | null = linkRow
        ? {
            id: String(linkRow.id),
            partnerAId: String(linkRow.partner_a_id),
            partnerBId: linkRow.partner_b_id ? String(linkRow.partner_b_id) : null,
            inviteCode: String(linkRow.invite_code),
            status: String(linkRow.status) as CoupleLink['status'],
            createdAt: new Date(String(linkRow.created_at)).toISOString(),
            unlinkedAt: linkRow.unlinked_at
              ? new Date(String(linkRow.unlinked_at)).toISOString()
              : null,
          }
        : null;

      let partner: UserProfile | null = null;
      if (coupleLink && coupleLink.status === 'ACTIVE') {
        const partnerId =
          coupleLink.partnerAId === viewerUserId
            ? coupleLink.partnerBId
            : coupleLink.partnerAId;
        if (partnerId) {
          const pRes = await q(
            `SELECT id, display_name, coaching_directness, intake_completed, created_at
             FROM users WHERE id = $1`,
            [partnerId]
          );
          if (pRes.rows[0]) {
            const p = pRes.rows[0];
            partner = {
              id: String(p.id),
              displayName: String(p.display_name),
              coachingDirectness: Number(p.coaching_directness),
              intakeCompleted: Boolean(p.intake_completed),
              createdAt: new Date(String(p.created_at)).toISOString(),
            };
          }
        }
      }

      // RLS automatically enforces owner_id = app.current_user_id on private_vault_items & raw_private_vents
      const vaultRes = await q(
        `SELECT id, owner_id, category, title, content, confidence_weight, last_reinforced_at, deleted_by_user
         FROM private_vault_items`
      );
      const allOwnVault: PrivateVaultItem[] = vaultRes.rows.map((r) => ({
        id: String(r.id),
        ownerId: String(r.owner_id),
        category: String(r.category) as PrivateVaultItem['category'],
        title: String(r.title),
        content: String(r.content),
        confidenceWeight: Number(r.confidence_weight),
        lastReinforcedAt: new Date(String(r.last_reinforced_at)).toISOString(),
        deletedByUser: Boolean(r.deleted_by_user),
      }));

      const manualRes = await q(
        `SELECT id, owner_id, couple_id, card_type, title, body, approved_by_owner
         FROM shared_manual_cards`
      );
      const allManual: SharedManualCard[] = manualRes.rows.map((r) => ({
        id: String(r.id),
        ownerId: String(r.owner_id),
        coupleId: r.couple_id ? String(r.couple_id) : null,
        cardType: String(r.card_type) as SharedManualCard['cardType'],
        title: String(r.title),
        body: String(r.body),
        approvedByOwner: Boolean(r.approved_by_owner),
      }));

      const propRes = await q(
        `SELECT id, couple_id, proposer_id, recipient_id, proposed_observation, status, created_at
         FROM partner_profile_proposals ORDER BY created_at DESC`
      );
      const allProposals: PartnerProfileProposal[] = propRes.rows.map((r) => ({
        id: String(r.id),
        coupleId: String(r.couple_id),
        proposerId: String(r.proposer_id),
        recipientId: String(r.recipient_id),
        proposedObservation: String(r.proposed_observation),
        status: String(r.status) as PartnerProfileProposal['status'],
        createdAt: new Date(String(r.created_at)).toISOString(),
      }));

      const threadRes = await q(
        `SELECT id, couple_id, created_by, title, topic_tags, is_perpetual_ibct_mode, status, closure_artifact, followup_due_at, created_at, updated_at
         FROM conflict_threads ORDER BY updated_at DESC`
      );
      const threads: ConflictThread[] = threadRes.rows.map((r) => ({
        id: String(r.id),
        coupleId: r.couple_id ? String(r.couple_id) : null,
        createdBy: String(r.created_by),
        title: String(r.title),
        topicTags: Array.isArray(r.topic_tags) ? (r.topic_tags as string[]) : [],
        themeEmbedding: [],
        isPerpetualIbctMode: Boolean(r.is_perpetual_ibct_mode),
        status: String(r.status) as ConflictThread['status'],
        closureArtifact: (r.closure_artifact as ConflictThread['closureArtifact']) ?? null,
        followupDueAt: r.followup_due_at
          ? new Date(String(r.followup_due_at)).toISOString()
          : null,
        createdAt: new Date(String(r.created_at)).toISOString(),
        updatedAt: new Date(String(r.updated_at)).toISOString(),
      }));

      const ventsRes = await q(
        `SELECT id, thread_id, owner_id, input_modality, arousal_level, raw_transcript, safety_regime, private_coaching_feedback, created_at
         FROM raw_private_vents ORDER BY created_at DESC`
      );
      const ownRawVents: RawPrivateVent[] = ventsRes.rows.map((r) => ({
        id: String(r.id),
        threadId: String(r.thread_id),
        ownerId: String(r.owner_id),
        inputModality: String(r.input_modality) as RawPrivateVent['inputModality'],
        arousalLevel: Number(r.arousal_level),
        rawTranscript: String(r.raw_transcript),
        safetyRegime: String(r.safety_regime) as RawPrivateVent['safetyRegime'],
        privateCoachingFeedback: r.private_coaching_feedback as RawPrivateVent['privateCoachingFeedback'],
        createdAt: new Date(String(r.created_at)).toISOString(),
      }));

      const turnsRes = await q(
        `SELECT id, thread_id, couple_id, author_id, turn_number, layered_summary, requires_empathy_gate, empathy_reflection_by_partner, empathy_verified, author_approved_at, created_at
         FROM curated_shared_turns ORDER BY turn_number ASC`
      );
      const visibleSharedTurns: CuratedSharedTurn[] = turnsRes.rows.map((r) => ({
        id: String(r.id),
        threadId: String(r.thread_id),
        coupleId: r.couple_id ? String(r.couple_id) : null,
        authorId: String(r.author_id),
        turnNumber: Number(r.turn_number),
        layeredSummary: r.layered_summary as CuratedSharedTurn['layeredSummary'],
        requiresEmpathyGate: Boolean(r.requires_empathy_gate),
        empathyReflectionByPartner: r.empathy_reflection_by_partner
          ? String(r.empathy_reflection_by_partner)
          : null,
        empathyVerified: Boolean(r.empathy_verified),
        authorApprovedAt: r.author_approved_at
          ? new Date(String(r.author_approved_at)).toISOString()
          : null,
        createdAt: new Date(String(r.created_at)).toISOString(),
      }));

      const insightsRes = await q(
        `SELECT id, thread_id, couple_id, issue_insight, process_insight, suggested_paths, updated_at
         FROM shared_mediator_insights`
      );
      const mediatorInsights: SharedMediatorInsight[] = insightsRes.rows.map((r) => ({
        id: String(r.id),
        threadId: String(r.thread_id),
        coupleId: r.couple_id ? String(r.couple_id) : null,
        issueInsight: String(r.issue_insight),
        processInsight: String(r.process_insight),
        suggestedPaths: (r.suggested_paths as SharedMediatorInsight['suggestedPaths']) ?? [],
        updatedAt: new Date(String(r.updated_at)).toISOString(),
      }));

      const ritualsRes = await q(
        `SELECT id, couple_id, author_id, ritual_type, payload, shared_with_partner, created_at
         FROM positive_rituals ORDER BY created_at DESC`
      );
      const positiveRituals: PositiveRitual[] = ritualsRes.rows.map((r) => ({
        id: String(r.id),
        coupleId: r.couple_id ? String(r.couple_id) : null,
        authorId: String(r.author_id),
        ritualType: String(r.ritual_type) as PositiveRitual['ritualType'],
        payload: r.payload as PositiveRitual['payload'],
        sharedWithPartner: Boolean(r.shared_with_partner),
        createdAt: new Date(String(r.created_at)).toISOString(),
      }));

      return {
        viewer,
        partner,
        coupleLink,
        ownVaultItems: allOwnVault.filter(
          (i) => !i.deletedByUser && i.category !== 'OVERRIDDEN_TRAIT'
        ),
        ownOverriddenTraits: allOwnVault.filter(
          (i) => i.deletedByUser || i.category === 'OVERRIDDEN_TRAIT'
        ),
        ownManualCards: allManual.filter((c) => c.ownerId === viewerUserId),
        partnerApprovedManualCards: allManual.filter(
          (c) => c.ownerId !== viewerUserId && c.approvedByOwner
        ),
        incomingProposals: allProposals.filter((p) => p.recipientId === viewerUserId),
        outgoingProposals: allProposals.filter((p) => p.proposerId === viewerUserId),
        threads,
        ownRawVents,
        visibleSharedTurns,
        mediatorInsights,
        positiveRituals,
        ownPrivateChats: [],
        ownMicroCheckIns: [],
      };
    });
  }

  async saveRawPrivateVent(ownerId: string, vent: RawPrivateVent): Promise<void> {
    await this.withUserTransaction(ownerId, async (q) => {
      await q(
        `INSERT INTO raw_private_vents
          (id, thread_id, owner_id, input_modality, arousal_level, raw_transcript, safety_regime, private_coaching_feedback, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
         ON CONFLICT (id) DO UPDATE SET
          raw_transcript = EXCLUDED.raw_transcript,
          safety_regime = EXCLUDED.safety_regime,
          private_coaching_feedback = EXCLUDED.private_coaching_feedback`,
        [
          vent.id,
          vent.threadId,
          ownerId,
          vent.inputModality,
          vent.arousalLevel,
          vent.rawTranscript,
          vent.safetyRegime,
          JSON.stringify(vent.privateCoachingFeedback),
          vent.createdAt,
        ]
      );
    });
  }

  async upsertCuratedSharedTurn(actorId: string, turn: CuratedSharedTurn): Promise<void> {
    await this.withUserTransaction(actorId, async (q) => {
      await q(
        `INSERT INTO curated_shared_turns
          (id, thread_id, couple_id, author_id, turn_number, layered_summary, requires_empathy_gate, empathy_reflection_by_partner, empathy_verified, author_approved_at, created_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET
          layered_summary = EXCLUDED.layered_summary,
          empathy_reflection_by_partner = EXCLUDED.empathy_reflection_by_partner,
          empathy_verified = EXCLUDED.empathy_verified,
          author_approved_at = EXCLUDED.author_approved_at`,
        [
          turn.id,
          turn.threadId,
          turn.coupleId,
          turn.authorId,
          turn.turnNumber,
          JSON.stringify(turn.layeredSummary),
          turn.requiresEmpathyGate,
          turn.empathyReflectionByPartner,
          turn.empathyVerified,
          turn.authorApprovedAt,
          turn.createdAt,
        ]
      );
    });
  }

  async unlinkCouple(viewerUserId: string): Promise<void> {
    await this.withUserTransaction(viewerUserId, async (q) => {
      await q(
        `UPDATE couple_links
         SET status = 'UNLINKED', unlinked_at = NOW()
         WHERE status = 'ACTIVE' AND (partner_a_id = $1 OR partner_b_id = $1)`,
        [viewerUserId]
      );
    });
  }

  async seedState(state: AttuneDatabaseState): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const u of state.users) {
        await client.query(
          `INSERT INTO users (id, display_name, coaching_directness, intake_completed, created_at)
           VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
          [u.id, u.displayName, u.coachingDirectness, u.intakeCompleted, u.createdAt]
        );
      }
      for (const c of state.coupleLinks) {
        await client.query(
          `INSERT INTO couple_links (id, partner_a_id, partner_b_id, invite_code, status, created_at, unlinked_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
          [c.id, c.partnerAId, c.partnerBId, c.inviteCode, c.status, c.createdAt, c.unlinkedAt]
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
