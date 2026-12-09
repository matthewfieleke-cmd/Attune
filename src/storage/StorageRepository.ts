import type {
  AttuneDatabaseState,
  AuditLedgerSnapshot,
  ConflictThread,
  CoupleLink,
  CuratedSharedTurn,
  MicroCheckIn,
  PartnerProfileProposal,
  PositiveRitual,
  PrivateChatMessage,
  PrivateVaultItem,
  RawPrivateVent,
  SharedManualCard,
  SharedMediatorInsight,
  UserProfile,
} from '../types/attune';

export interface ScopedViewerSnapshot {
  viewer: UserProfile;
  partner: UserProfile | null;
  coupleLink: CoupleLink | null;
  ownVaultItems: PrivateVaultItem[];
  ownOverriddenTraits: PrivateVaultItem[];
  ownManualCards: SharedManualCard[];
  partnerApprovedManualCards: SharedManualCard[];
  incomingProposals: PartnerProfileProposal[];
  outgoingProposals: PartnerProfileProposal[];
  threads: ConflictThread[];
  ownRawVents: RawPrivateVent[];
  visibleSharedTurns: CuratedSharedTurn[];
  mediatorInsights: SharedMediatorInsight[];
  positiveRituals: PositiveRitual[];
  ownPrivateChats: PrivateChatMessage[];
  ownMicroCheckIns: MicroCheckIn[];
}

/**
 * Unified StorageRepository contract implemented identically by:
 * 1) NeonPostgresRepository (server-side PostgreSQL RLS keyed to app.current_user_id)
 * 2) IsolatedLocalVaultRepository (browser localStorage with identical owner_id firewall enforcement)
 */
export interface StorageRepository {
  readonly adapterName:
    | 'FirestoreVaultRepository'
    | 'NeonPostgresRepository'
    | 'IsolatedLocalVaultRepository';

  getScopedSnapshot(viewerUserId: string): Promise<ScopedViewerSnapshot>;
  getAuditLedger(viewerUserId: string): Promise<AuditLedgerSnapshot>;

  // Account & Couple Linking
  upsertUser(user: UserProfile): Promise<void>;
  updateCoachingDirectness(userId: string, directness: number): Promise<void>;
  markIntakeCompleted(userId: string): Promise<void>;
  createOrJoinCoupleByCode(
    userId: string,
    displayName: string,
    inviteCode: string
  ): Promise<CoupleLink>;
  createFreshCoupleInvite?(
    userId: string,
    displayName: string
  ): Promise<CoupleLink>;
  unlinkCouple(viewerUserId: string): Promise<void>;
  relinkDemoCouple?(): Promise<void>;

  // Tier 1 Private Vault (strictly owner-scoped)
  upsertVaultItem(ownerId: string, item: PrivateVaultItem): Promise<void>;
  softDeleteVaultItemAsOverridden(ownerId: string, itemId: string): Promise<void>;
  graduateVaultItem(ownerId: string, itemId: string): Promise<void>;

  // Tier 2 Shared Manual & Proposals
  upsertManualCard(ownerId: string, card: SharedManualCard): Promise<void>;
  deleteManualCard(ownerId: string, cardId: string): Promise<void>;
  submitPartnerProposal(
    proposerId: string,
    proposal: PartnerProfileProposal
  ): Promise<void>;
  resolvePartnerProposal(
    recipientId: string,
    proposalId: string,
    decision: 'APPROVED' | 'DECLINED',
    editedObservation?: string
  ): Promise<void>;

  // Mediation Threads, Raw Vents & Curated Turns
  upsertConflictThread(viewerUserId: string, thread: ConflictThread): Promise<void>;
  saveRawPrivateVent(ownerId: string, vent: RawPrivateVent): Promise<void>;
  upsertCuratedSharedTurn(
    actorId: string,
    turn: CuratedSharedTurn
  ): Promise<void>;
  upsertMediatorInsight(
    viewerUserId: string,
    insight: SharedMediatorInsight
  ): Promise<void>;

  // Calm-Week Rituals, Private Chat & Micro Check-ins
  upsertPositiveRitual(actorId: string, ritual: PositiveRitual): Promise<void>;
  appendPrivateChat(ownerId: string, message: PrivateChatMessage): Promise<void>;
  answerMicroCheckIn(ownerId: string, checkInId: string, answer: string): Promise<void>;

  // Data Portability, Wipe & Demo Seeding
  exportUserData(viewerUserId: string): Promise<Record<string, unknown>>;
  wipeHistory(viewerUserId: string, scope: 'SHARED' | 'PERSONAL'): Promise<void>;
  seedState(state: AttuneDatabaseState): Promise<void>;
}
