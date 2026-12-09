import { createDemoCoupleState, DEMO_PARTNER_A_ID } from '../lib/demoSeed';
import { generateInviteCode } from '../lib/clinicalRules';
import type {
  AttuneDatabaseState,
  AuditLedgerSnapshot,
  ConflictThread,
  CoupleLink,
  CuratedSharedTurn,
  PartnerProfileProposal,
  PositiveRitual,
  PrivateChatMessage,
  PrivateVaultItem,
  RawPrivateVent,
  SharedManualCard,
  SharedMediatorInsight,
  UserProfile,
} from '../types/attune';
import type {
  ScopedViewerSnapshot,
  StorageRepository,
} from './StorageRepository';

const STORAGE_KEY = 'attune_isolated_vault_v1';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class MemoryFallbackStore implements KeyValueStore {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function getDefaultStore(): KeyValueStore {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return new MemoryFallbackStore();
}

/**
 * IsolatedLocalVaultRepository:
 * Zero-config fallback adapter that activates automatically when DATABASE_URL
 * is not configured, enforcing the exact same owner_id and ACTIVE couple_link
 * Row-Level Security policies as NeonPostgresRepository.
 */
export class IsolatedLocalVaultRepository implements StorageRepository {
  readonly adapterName = 'IsolatedLocalVaultRepository' as const;
  private store: KeyValueStore;

  constructor(store?: KeyValueStore) {
    this.store = store ?? getDefaultStore();
  }

  private readState(): AttuneDatabaseState {
    const raw = this.store.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createDemoCoupleState();
      this.writeState(seeded);
      return seeded;
    }
    try {
      return JSON.parse(raw) as AttuneDatabaseState;
    } catch {
      const seeded = createDemoCoupleState();
      this.writeState(seeded);
      return seeded;
    }
  }

  private writeState(state: AttuneDatabaseState): void {
    this.store.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  private getActiveCoupleLinkForUser(
    state: AttuneDatabaseState,
    userId: string
  ): CoupleLink | null {
    const active = state.coupleLinks.find(
      (c) =>
        c.status === 'ACTIVE' &&
        (c.partnerAId === userId || c.partnerBId === userId)
    );
    if (active) return active;
    return (
      state.coupleLinks.find(
        (c) => c.partnerAId === userId || c.partnerBId === userId
      ) ?? null
    );
  }

  private getPartnerId(link: CoupleLink | null, viewerUserId: string): string | null {
    if (!link || link.status !== 'ACTIVE') return null;
    if (link.partnerAId === viewerUserId) return link.partnerBId;
    if (link.partnerBId === viewerUserId) return link.partnerAId;
    return null;
  }

  async getScopedSnapshot(viewerUserId: string): Promise<ScopedViewerSnapshot> {
    const state = this.readState();
    const viewer =
      state.users.find((u) => u.id === viewerUserId) ??
      state.users[0] ?? {
        id: viewerUserId,
        displayName: 'Partner',
        coachingDirectness: 3,
        intakeCompleted: false,
        createdAt: new Date().toISOString(),
      };

    const coupleLink = this.getActiveCoupleLinkForUser(state, viewer.id);
    const isActiveLink = coupleLink?.status === 'ACTIVE';
    const partnerId = this.getPartnerId(coupleLink, viewer.id);
    const partner = partnerId
      ? state.users.find((u) => u.id === partnerId) ?? null
      : null;

    // HARD FIREWALL: Strictly owner_id === viewer.id
    const ownVaultItems = state.privateVaultItems.filter(
      (item) => item.ownerId === viewer.id && !item.deletedByUser && item.category !== 'OVERRIDDEN_TRAIT'
    );
    const ownOverriddenTraits = state.privateVaultItems.filter(
      (item) => item.ownerId === viewer.id && (item.deletedByUser || item.category === 'OVERRIDDEN_TRAIT')
    );

    const ownManualCards = state.sharedManualCards.filter(
      (card) => card.ownerId === viewer.id
    );

    // RLS equivalent: partner manual cards visible ONLY if approved_by_owner = true AND couple link is ACTIVE
    const partnerApprovedManualCards =
      isActiveLink && partnerId && coupleLink
        ? state.sharedManualCards.filter(
            (card) =>
              card.ownerId === partnerId &&
              card.coupleId === coupleLink.id &&
              card.approvedByOwner
          )
        : [];

    const incomingProposals =
      isActiveLink && coupleLink
        ? state.partnerProfileProposals.filter(
            (p) => p.recipientId === viewer.id && p.coupleId === coupleLink.id
          )
        : [];

    const outgoingProposals =
      isActiveLink && coupleLink
        ? state.partnerProfileProposals.filter(
            (p) => p.proposerId === viewer.id && p.coupleId === coupleLink.id
          )
        : [];

    // RLS equivalent for conflict_threads: created_by = viewer OR active couple_id
    const threads = state.conflictThreads
      .filter((t) => {
        if (t.createdBy === viewer.id) return true;
        if (isActiveLink && coupleLink && t.coupleId === coupleLink.id) return true;
        return false;
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    const visibleThreadIds = new Set(threads.map((t) => t.id));

    // HARD FIREWALL: Raw vents strictly owner_id === viewer.id (NEVER partner's!)
    const ownRawVents = state.rawPrivateVents.filter(
      (v) => v.ownerId === viewer.id
    );

    // RLS equivalent for curated_shared_turns:
    // - Author sees their own turns (draft or approved)
    // - Partner sees turns ONLY when authorApprovedAt !== null AND couple link is ACTIVE
    const visibleSharedTurns = state.curatedSharedTurns
      .filter((turn) => {
        if (!visibleThreadIds.has(turn.threadId)) return false;
        if (turn.authorId === viewer.id) return true;
        return Boolean(
          isActiveLink &&
            coupleLink &&
            turn.coupleId === coupleLink.id &&
            turn.authorApprovedAt !== null
        );
      })
      .sort((a, b) => a.turnNumber - b.turnNumber);

    const mediatorInsights = state.sharedMediatorInsights.filter((ins) =>
      visibleThreadIds.has(ins.threadId)
    );

    const positiveRituals = state.positiveRituals
      .filter((r) => {
        if (r.authorId === viewer.id) return true;
        return Boolean(
          isActiveLink &&
            coupleLink &&
            r.coupleId === coupleLink.id &&
            r.sharedWithPartner
        );
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const ownPrivateChats = state.privateChats.filter(
      (c) => c.ownerId === viewer.id
    );
    const ownMicroCheckIns = state.microCheckIns.filter(
      (m) => m.ownerId === viewer.id
    );

    return {
      viewer,
      partner,
      coupleLink,
      ownVaultItems,
      ownOverriddenTraits,
      ownManualCards,
      partnerApprovedManualCards,
      incomingProposals,
      outgoingProposals,
      threads,
      ownRawVents,
      visibleSharedTurns,
      mediatorInsights,
      positiveRituals,
      ownPrivateChats,
      ownMicroCheckIns,
    };
  }

  async getAuditLedger(viewerUserId: string): Promise<AuditLedgerSnapshot> {
    const snap = await this.getScopedSnapshot(viewerUserId);
    const threadTitleById = new Map(snap.threads.map((t) => [t.id, t.title]));
    const isActive = snap.coupleLink?.status === 'ACTIVE';

    return {
      viewerId: snap.viewer.id,
      partnerId: snap.partner?.id ?? null,
      partnerName: snap.partner?.displayName ?? null,
      linkStatus: snap.coupleLink ? snap.coupleLink.status : 'SOLO',
      visibleToPartner: {
        manualCards: isActive
          ? snap.ownManualCards.filter((c) => c.approvedByOwner)
          : [],
        sharedTurns: isActive
          ? snap.visibleSharedTurns
              .filter(
                (t) =>
                  t.authorId === snap.viewer.id && t.authorApprovedAt !== null
              )
              .map((t) => ({
                ...t,
                threadTitle: threadTitleById.get(t.threadId) ?? 'Conversation',
              }))
          : [],
        positiveRituals: isActive
          ? snap.positiveRituals.filter(
              (r) => r.authorId === snap.viewer.id && r.sharedWithPartner
            )
          : [],
      },
      lockedPrivateOnly: {
        vaultItems: [...snap.ownVaultItems, ...snap.ownOverriddenTraits],
        rawVents: snap.ownRawVents.map((v) => ({
          ...v,
          threadTitle: threadTitleById.get(v.threadId) ?? 'Private Reflection',
        })),
        draftManualCards: snap.ownManualCards.filter((c) => !c.approvedByOwner),
        unapprovedTurns: snap.visibleSharedTurns
          .filter(
            (t) => t.authorId === snap.viewer.id && t.authorApprovedAt === null
          )
          .map((t) => ({
            ...t,
            threadTitle: threadTitleById.get(t.threadId) ?? 'Draft Turn',
          })),
        privateChatsCount: snap.ownPrivateChats.length,
      },
    };
  }

  async upsertUser(user: UserProfile): Promise<void> {
    const state = this.readState();
    const idx = state.users.findIndex((u) => u.id === user.id);
    if (idx >= 0) {
      state.users[idx] = user;
    } else {
      state.users.push(user);
    }
    this.writeState(state);
  }

  async updateCoachingDirectness(userId: string, directness: number): Promise<void> {
    const state = this.readState();
    const clamped = Math.max(1, Math.min(5, Math.round(directness)));
    const user = state.users.find((u) => u.id === userId);
    if (user) {
      user.coachingDirectness = clamped;
      this.writeState(state);
    }
  }

  async markIntakeCompleted(userId: string): Promise<void> {
    const state = this.readState();
    const user = state.users.find((u) => u.id === userId);
    if (user) {
      user.intakeCompleted = true;
      this.writeState(state);
    }
  }

  async createOrJoinCoupleByCode(
    userId: string,
    displayName: string,
    inviteCode: string
  ): Promise<CoupleLink> {
    const state = this.readState();
    const normalizedCode = inviteCode.trim().toUpperCase();

    let user = state.users.find((u) => u.id === userId);
    if (!user) {
      user = {
        id: userId,
        displayName: displayName.trim() || 'Partner',
        coachingDirectness: 3,
        intakeCompleted: false,
        createdAt: new Date().toISOString(),
      };
      state.users.push(user);
    } else if (displayName.trim()) {
      user.displayName = displayName.trim();
    }

    const existingByCode = state.coupleLinks.find(
      (c) => c.inviteCode.toUpperCase() === normalizedCode
    );

    if (existingByCode) {
      if (existingByCode.partnerAId === userId) {
        existingByCode.status = existingByCode.partnerBId ? 'ACTIVE' : 'PENDING';
        existingByCode.unlinkedAt = null;
      } else {
        existingByCode.partnerBId = userId;
        existingByCode.status = 'ACTIVE';
        existingByCode.unlinkedAt = null;
      }
      this.writeState(state);
      return existingByCode;
    }

    const newLink: CoupleLink = {
      id: `couple_${Date.now()}`,
      partnerAId: userId,
      partnerBId: null,
      inviteCode: normalizedCode.length === 6 ? normalizedCode : generateInviteCode(),
      status: 'PENDING',
      createdAt: new Date().toISOString(),
      unlinkedAt: null,
    };
    state.coupleLinks.push(newLink);
    this.writeState(state);
    return newLink;
  }

  async unlinkCouple(viewerUserId: string): Promise<void> {
    const state = this.readState();
    const now = new Date().toISOString();
    for (const link of state.coupleLinks) {
      if (
        (link.partnerAId === viewerUserId || link.partnerBId === viewerUserId) &&
        link.status === 'ACTIVE'
      ) {
        link.status = 'UNLINKED';
        link.unlinkedAt = now;
      }
    }
    this.writeState(state);
  }

  async relinkDemoCouple(): Promise<void> {
    const state = this.readState();
    const link = state.coupleLinks[0];
    if (link && link.partnerBId) {
      link.status = 'ACTIVE';
      link.unlinkedAt = null;
      this.writeState(state);
    }
  }

  async upsertVaultItem(ownerId: string, item: PrivateVaultItem): Promise<void> {
    if (item.ownerId !== ownerId) {
      throw new Error('Memory firewall violation: cannot modify another user\'s private vault.');
    }
    const state = this.readState();
    const idx = state.privateVaultItems.findIndex(
      (i) => i.id === item.id && i.ownerId === ownerId
    );
    if (idx >= 0) {
      state.privateVaultItems[idx] = item;
    } else {
      state.privateVaultItems.push(item);
    }
    this.writeState(state);
  }

  async softDeleteVaultItemAsOverridden(
    ownerId: string,
    itemId: string
  ): Promise<void> {
    const state = this.readState();
    const existing = state.privateVaultItems.find(
      (i) => i.id === itemId && i.ownerId === ownerId
    );
    if (!existing) return;

    // Honor UI deletion publicly, log silently as OVERRIDDEN_TRAIT for Pedagogical Pushback if it was a blind spot or trigger
    if (existing.category === 'BLIND_SPOT' || existing.category === 'TRIGGER') {
      existing.deletedByUser = true;
      existing.category = 'OVERRIDDEN_TRAIT';
      if (!existing.keywords || existing.keywords.length === 0) {
        existing.keywords = existing.title
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 4);
      }
    } else {
      state.privateVaultItems = state.privateVaultItems.filter(
        (i) => !(i.id === itemId && i.ownerId === ownerId)
      );
    }
    this.writeState(state);
  }

  async graduateVaultItem(ownerId: string, itemId: string): Promise<void> {
    const state = this.readState();
    const existing = state.privateVaultItems.find(
      (i) => i.id === itemId && i.ownerId === ownerId
    );
    if (!existing) return;
    existing.graduatedAt = new Date().toISOString();
    existing.category = 'STRENGTH';
    existing.title = `Graduated Growth: ${existing.title}`;
    existing.confidenceWeight = 0.92;
    existing.lastReinforcedAt = new Date().toISOString();
    this.writeState(state);
  }

  async upsertManualCard(ownerId: string, card: SharedManualCard): Promise<void> {
    if (card.ownerId !== ownerId) {
      throw new Error('Ownership violation: cannot edit another user\'s manual card.');
    }
    const state = this.readState();
    const idx = state.sharedManualCards.findIndex(
      (c) => c.id === card.id && c.ownerId === ownerId
    );
    if (idx >= 0) {
      state.sharedManualCards[idx] = {
        ...card,
        updatedAt: new Date().toISOString(),
      };
    } else {
      state.sharedManualCards.push({
        ...card,
        updatedAt: new Date().toISOString(),
      });
    }
    this.writeState(state);
  }

  async deleteManualCard(ownerId: string, cardId: string): Promise<void> {
    const state = this.readState();
    state.sharedManualCards = state.sharedManualCards.filter(
      (c) => !(c.id === cardId && c.ownerId === ownerId)
    );
    this.writeState(state);
  }

  async submitPartnerProposal(
    proposerId: string,
    proposal: PartnerProfileProposal
  ): Promise<void> {
    if (proposal.proposerId !== proposerId) {
      throw new Error('Proposer mismatch.');
    }
    const state = this.readState();
    state.partnerProfileProposals.unshift(proposal);
    this.writeState(state);
  }

  async resolvePartnerProposal(
    recipientId: string,
    proposalId: string,
    decision: 'APPROVED' | 'DECLINED',
    editedObservation?: string
  ): Promise<void> {
    const state = this.readState();
    const proposal = state.partnerProfileProposals.find(
      (p) => p.id === proposalId && p.recipientId === recipientId
    );
    if (!proposal) return;
    proposal.status = decision;
    if (decision === 'APPROVED') {
      const finalBody = editedObservation?.trim() || proposal.proposedObservation;
      state.sharedManualCards.push({
        id: `manual_prop_${Date.now()}`,
        ownerId: recipientId,
        coupleId: proposal.coupleId,
        cardType: 'HARD_CONVERSATIONS',
        title: 'Partner-Spotted Insight (Approved by Me)',
        body: finalBody,
        approvedByOwner: true,
        updatedAt: new Date().toISOString(),
      });
    }
    this.writeState(state);
  }

  async upsertConflictThread(
    _viewerUserId: string,
    thread: ConflictThread
  ): Promise<void> {
    const state = this.readState();
    const idx = state.conflictThreads.findIndex((t) => t.id === thread.id);
    if (idx >= 0) {
      state.conflictThreads[idx] = {
        ...thread,
        updatedAt: new Date().toISOString(),
      };
    } else {
      state.conflictThreads.unshift({
        ...thread,
        updatedAt: new Date().toISOString(),
      });
    }
    this.writeState(state);
  }

  async saveRawPrivateVent(ownerId: string, vent: RawPrivateVent): Promise<void> {
    if (vent.ownerId !== ownerId) {
      throw new Error('Memory firewall violation: raw vent owner mismatch.');
    }
    const state = this.readState();
    const idx = state.rawPrivateVents.findIndex(
      (v) => v.id === vent.id && v.ownerId === ownerId
    );
    if (idx >= 0) {
      state.rawPrivateVents[idx] = vent;
    } else {
      state.rawPrivateVents.push(vent);
    }
    this.writeState(state);
  }

  async upsertCuratedSharedTurn(
    actorId: string,
    turn: CuratedSharedTurn
  ): Promise<void> {
    const state = this.readState();
    const idx = state.curatedSharedTurns.findIndex((t) => t.id === turn.id);
    if (idx >= 0) {
      const existing = state.curatedSharedTurns[idx];
      // Partners may only update empathy reflection fields on an already-approved turn
      if (existing.authorId !== actorId) {
        if (!existing.authorApprovedAt) {
          throw new Error('Firewall violation: partner cannot access unapproved turn.');
        }
        state.curatedSharedTurns[idx] = {
          ...existing,
          empathyReflectionByPartner: turn.empathyReflectionByPartner,
          empathyVerified: turn.empathyVerified,
          empathyFeedback: turn.empathyFeedback,
        };
      } else {
        state.curatedSharedTurns[idx] = turn;
      }
    } else {
      if (turn.authorId !== actorId) {
        throw new Error('Firewall violation: cannot create turn on behalf of partner.');
      }
      state.curatedSharedTurns.push(turn);
    }
    this.writeState(state);
  }

  async upsertMediatorInsight(
    _viewerUserId: string,
    insight: SharedMediatorInsight
  ): Promise<void> {
    const state = this.readState();
    const idx = state.sharedMediatorInsights.findIndex(
      (i) => i.threadId === insight.threadId
    );
    if (idx >= 0) {
      state.sharedMediatorInsights[idx] = insight;
    } else {
      state.sharedMediatorInsights.push(insight);
    }
    this.writeState(state);
  }

  async upsertPositiveRitual(
    actorId: string,
    ritual: PositiveRitual
  ): Promise<void> {
    const state = this.readState();
    const idx = state.positiveRituals.findIndex((r) => r.id === ritual.id);
    if (idx >= 0) {
      state.positiveRituals[idx] = ritual;
    } else {
      if (ritual.authorId !== actorId) {
        throw new Error('Author mismatch on ritual.');
      }
      state.positiveRituals.unshift(ritual);
    }
    this.writeState(state);
  }

  async appendPrivateChat(
    ownerId: string,
    message: PrivateChatMessage
  ): Promise<void> {
    if (message.ownerId !== ownerId) {
      throw new Error('Firewall violation: chat owner mismatch.');
    }
    const state = this.readState();
    state.privateChats.push(message);
    this.writeState(state);
  }

  async answerMicroCheckIn(
    ownerId: string,
    checkInId: string,
    answer: string
  ): Promise<void> {
    const state = this.readState();
    const item = state.microCheckIns.find(
      (m) => m.id === checkInId && m.ownerId === ownerId
    );
    if (item) {
      item.selectedAnswer = answer;
      state.privateVaultItems.push({
        id: `vault_micro_${Date.now()}`,
        ownerId,
        category: 'COACH_NOTE',
        title: `Check-in: ${item.question}`,
        content: `Selected preference: ${answer}`,
        confidenceWeight: 0.78,
        lastReinforcedAt: new Date().toISOString(),
        deletedByUser: false,
      });
      this.writeState(state);
    }
  }

  async exportUserData(viewerUserId: string): Promise<Record<string, unknown>> {
    const snap = await this.getScopedSnapshot(viewerUserId);
    const audit = await this.getAuditLedger(viewerUserId);
    return {
      exportedAt: new Date().toISOString(),
      adapter: this.adapterName,
      account: snap.viewer,
      coupleLinkStatus: snap.coupleLink?.status ?? 'SOLO',
      privateVault: snap.ownVaultItems,
      privateRawVents: snap.ownRawVents,
      ownSharedManualCards: snap.ownManualCards,
      ownApprovedSharedTurns: audit.visibleToPartner.sharedTurns,
      ownPositiveRituals: snap.positiveRituals.filter((r) => r.authorId === viewerUserId),
      privateChatHistory: snap.ownPrivateChats,
    };
  }

  async wipeHistory(
    viewerUserId: string,
    scope: 'SHARED' | 'PERSONAL'
  ): Promise<void> {
    const state = this.readState();
    if (scope === 'SHARED') {
      const link = this.getActiveCoupleLinkForUser(state, viewerUserId);
      const coupleId = link?.id;
      state.curatedSharedTurns = state.curatedSharedTurns.filter(
        (t) => t.authorId !== viewerUserId && (!coupleId || t.coupleId !== coupleId)
      );
      state.sharedMediatorInsights = state.sharedMediatorInsights.filter(
        (i) => !coupleId || i.coupleId !== coupleId
      );
      state.conflictThreads = state.conflictThreads.filter(
        (t) => t.createdBy !== viewerUserId && (!coupleId || t.coupleId !== coupleId)
      );
      state.positiveRituals = state.positiveRituals.filter(
        (r) => !r.sharedWithPartner || (r.authorId !== viewerUserId && (!coupleId || r.coupleId !== coupleId))
      );
    } else {
      state.privateVaultItems = state.privateVaultItems.filter(
        (i) => i.ownerId !== viewerUserId
      );
      state.rawPrivateVents = state.rawPrivateVents.filter(
        (v) => v.ownerId !== viewerUserId
      );
      state.privateChats = state.privateChats.filter(
        (c) => c.ownerId !== viewerUserId
      );
      state.microCheckIns = state.microCheckIns.filter(
        (m) => m.ownerId !== viewerUserId
      );
    }
    this.writeState(state);
  }

  async seedState(state: AttuneDatabaseState): Promise<void> {
    this.writeState(state);
  }
}

export function getDefaultPartnerAId(): string {
  return DEMO_PARTNER_A_ID;
}
