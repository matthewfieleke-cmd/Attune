import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  computeDecayedConfidence,
  computeDeterministicThemeEmbedding,
  generateInviteCode,
} from '../lib/clinicalRules';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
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
  SuggestedPath,
  UserProfile,
} from '../types/attune';
import type {
  ScopedViewerSnapshot,
  StorageRepository,
} from './StorageRepository';

function extractTraitKeywords(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4)
    )
  ).slice(0, 10);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

function toIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return new Date().toISOString();
}

function toUserProfile(data: DocumentData): UserProfile {
  return {
    id: String(data.id),
    displayName: String(data.displayName || 'Partner'),
    coachingDirectness: Number(data.coachingDirectness ?? 3),
    intakeCompleted: Boolean(data.intakeCompleted),
    createdAt: toIso(data.createdAt),
  };
}

function toCoupleLink(data: DocumentData): CoupleLink {
  return {
    id: String(data.id),
    partnerAId: String(data.partnerAId),
    partnerBId: data.partnerBId ? String(data.partnerBId) : null,
    inviteCode: String(data.inviteCode),
    status: data.status as CoupleLink['status'],
    createdAt: toIso(data.createdAt),
    unlinkedAt: data.unlinkedAt ? String(data.unlinkedAt) : null,
  };
}

function toVaultItem(data: DocumentData): PrivateVaultItem {
  const lastReinforcedAt = String(data.lastReinforcedAt || toIso(data.updatedAt));
  const baseWeight = Number(data.confidenceWeight ?? 0.8);
  return {
    id: String(data.id),
    ownerId: String(data.ownerId),
    category: data.category as PrivateVaultItem['category'],
    title: String(data.title),
    content: String(data.content),
    confidenceWeight: computeDecayedConfidence(baseWeight, lastReinforcedAt),
    lastReinforcedAt,
    deletedByUser: Boolean(data.deletedByUser),
    graduatedAt: data.graduatedAt ? String(data.graduatedAt) : null,
    keywords: Array.isArray(data.keywords) ? data.keywords.map(String) : undefined,
  };
}

function toRawVent(data: DocumentData): RawPrivateVent {
  return {
    id: String(data.id),
    threadId: String(data.threadId),
    ownerId: String(data.ownerId),
    inputModality: data.inputModality as RawPrivateVent['inputModality'],
    arousalLevel: Number(data.arousalLevel ?? 5),
    rawTranscript: String(data.rawTranscript),
    safetyRegime: data.safetyRegime as RawPrivateVent['safetyRegime'],
    privateCoachingFeedback: data.privateCoachingFeedback,
    createdAt: toIso(data.createdAt),
  };
}

function toPrivateChat(data: DocumentData): PrivateChatMessage {
  return {
    id: String(data.id),
    ownerId: String(data.ownerId),
    channel: data.channel as PrivateChatMessage['channel'],
    role: data.role as PrivateChatMessage['role'],
    text: String(data.text),
    modality: data.modality ?? undefined,
    pedagogicalPushback: data.pedagogicalPushback ?? null,
    createdAt: toIso(data.createdAt),
  };
}

function toMicroCheckIn(data: DocumentData): MicroCheckIn {
  return {
    id: String(data.id),
    ownerId: String(data.ownerId),
    question: String(data.question),
    options: Array.isArray(data.options) ? data.options.map(String) : [],
    selectedAnswer: data.selectedAnswer ? String(data.selectedAnswer) : null,
    createdAt: toIso(data.createdAt),
  };
}

function toManualCard(data: DocumentData): SharedManualCard {
  return {
    id: String(data.id),
    ownerId: String(data.ownerId),
    coupleId: data.coupleId ? String(data.coupleId) : null,
    cardType: data.cardType as SharedManualCard['cardType'],
    title: String(data.title),
    body: String(data.body),
    approvedByOwner: Boolean(data.approvedByOwner),
    updatedAt: toIso(data.updatedAt),
  };
}

function toProposal(data: DocumentData): PartnerProfileProposal {
  return {
    id: String(data.id),
    coupleId: String(data.coupleId),
    proposerId: String(data.proposerId),
    recipientId: String(data.recipientId),
    proposedObservation: String(data.proposedObservation),
    status: data.status as PartnerProfileProposal['status'],
    createdAt: toIso(data.createdAt),
  };
}

function toThread(data: DocumentData): ConflictThread {
  const tags = Array.isArray(data.topicTags) ? data.topicTags.map(String) : [];
  const title = String(data.title);
  return {
    id: String(data.id),
    coupleId: String(data.coupleId),
    createdBy: String(data.createdBy),
    title,
    topicTags: tags,
    themeEmbedding: computeDeterministicThemeEmbedding(tags, title),
    isPerpetualIbctMode: Boolean(data.isPerpetualIbctMode),
    perpetualDetectionReason: data.perpetualDetectionReason
      ? String(data.perpetualDetectionReason)
      : null,
    status: data.status as ConflictThread['status'],
    closureArtifact: data.closureArtifact ?? null,
    followupDueAt: data.followupDueAt ? String(data.followupDueAt) : null,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function toTurn(data: DocumentData): CuratedSharedTurn {
  return {
    id: String(data.id),
    threadId: String(data.threadId),
    coupleId: String(data.coupleId),
    authorId: String(data.authorId),
    turnNumber: Number(data.turnNumber ?? 1),
    layeredSummary: data.layeredSummary,
    requiresEmpathyGate: Boolean(data.requiresEmpathyGate),
    empathyReflectionByPartner: data.empathyReflectionByPartner
      ? String(data.empathyReflectionByPartner)
      : null,
    empathyVerified: Boolean(data.empathyVerified),
    empathyFeedback: data.empathyFeedback ? String(data.empathyFeedback) : null,
    authorApprovedAt: String(data.authorApprovedAt || toIso(data.createdAt)),
    createdAt: toIso(data.createdAt),
  };
}

function toInsight(data: DocumentData): SharedMediatorInsight {
  return {
    id: String(data.id),
    threadId: String(data.threadId),
    coupleId: String(data.coupleId),
    issueInsight: String(data.issueInsight),
    processInsight: String(data.processInsight),
    perpetualPatternSummary: data.perpetualPatternSummary
      ? String(data.perpetualPatternSummary)
      : null,
    suggestedPaths: Array.isArray(data.suggestedPaths)
      ? (data.suggestedPaths as SuggestedPath[])
      : [],
    updatedAt: toIso(data.updatedAt),
  };
}

function toRitual(data: DocumentData): PositiveRitual {
  return {
    id: String(data.id),
    coupleId: String(data.coupleId),
    authorId: String(data.authorId),
    ritualType: data.ritualType as PositiveRitual['ritualType'],
    payload: data.payload ?? {},
    sharedWithPartner: Boolean(data.sharedWithPartner),
    createdAt: toIso(data.createdAt),
  };
}

function buildAuditLedger(snapshot: ScopedViewerSnapshot): AuditLedgerSnapshot {
  const { viewer, partner, coupleLink } = snapshot;
  const threadTitles = new Map(snapshot.threads.map((t) => [t.id, t.title]));
  const isActivelyLinked = coupleLink?.status === 'ACTIVE' && Boolean(partner);

  const visibleToPartner = isActivelyLinked
    ? {
        manualCards: snapshot.ownManualCards.filter((c) => c.approvedByOwner),
        sharedTurns: snapshot.visibleSharedTurns
          .filter((t) => t.authorId === viewer.id && Boolean(t.authorApprovedAt))
          .map((t) => ({
            ...t,
            threadTitle: threadTitles.get(t.threadId) ?? 'Shared Thread',
          })),
        positiveRituals: snapshot.positiveRituals.filter(
          (r) => r.authorId === viewer.id && r.sharedWithPartner
        ),
      }
    : { manualCards: [], sharedTurns: [], positiveRituals: [] };

  return {
    viewerId: viewer.id,
    partnerId: partner?.id ?? null,
    partnerName: partner?.displayName ?? null,
    linkStatus: coupleLink?.status ?? 'SOLO',
    visibleToPartner,
    lockedPrivateOnly: {
      vaultItems: snapshot.ownVaultItems,
      rawVents: snapshot.ownRawVents.map((v) => ({
        ...v,
        threadTitle: threadTitles.get(v.threadId) ?? 'Private Reflection',
      })),
      draftManualCards: snapshot.ownManualCards.filter((c) => !c.approvedByOwner),
      unapprovedTurns: snapshot.visibleSharedTurns
        .filter((t) => t.authorId === viewer.id && !t.authorApprovedAt)
        .map((t) => ({
          ...t,
          threadTitle: threadTitles.get(t.threadId) ?? 'Shared Thread',
        })),
      privateChatsCount: snapshot.ownPrivateChats.length,
    },
  };
}

export class FirestoreVaultRepository implements StorageRepository {
  readonly adapterName = 'FirestoreVaultRepository' as const;
  private activeCoupleIdCache = new Map<string, string | null>();
  private coupleDocCache = new Map<string, DocumentData | null>();

  private async resolveActiveCoupleId(userId: string): Promise<string | null> {
    if (this.activeCoupleIdCache.has(userId)) {
      return this.activeCoupleIdCache.get(userId) ?? null;
    }
    const userPath = `users/${userId}`;
    try {
      const snap = await getDoc(doc(db, 'users', userId));
      const activeCoupleId = snap.exists()
        ? (snap.data().activeCoupleId as string | null) ?? null
        : null;
      this.activeCoupleIdCache.set(userId, activeCoupleId);
      return activeCoupleId;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  }

  /**
   * Initializes a newly signed-in Google user's private vault and a PENDING
   * 6-character couple invite code so they can start solo immediately and link
   * their spouse whenever ready.
   */
  async ensureUserInitialized(firebaseUser: {
    uid: string;
    displayName: string | null;
  }): Promise<void> {
    const uid = firebaseUser.uid;
    const userRef = doc(db, 'users', uid);
    try {
      const existing = await getDoc(userRef);
      if (existing.exists()) {
        this.activeCoupleIdCache.set(
          uid,
          (existing.data().activeCoupleId as string | null) ?? null
        );
        return;
      }

      const safeName =
        clampStr(firebaseUser.displayName?.split(' ')[0] || firebaseUser.displayName, 80) ||
        'Partner';
      const coupleId = sanitizeId(`couple_${uid.slice(0, 10)}_${Date.now()}`);
      const inviteCode = generateInviteCode();

      const batch = writeBatch(db);
      batch.set(doc(db, 'couples', coupleId), {
        id: coupleId,
        partnerAId: uid,
        partnerAName: safeName,
        partnerBId: null,
        partnerBName: null,
        inviteCode,
        status: 'PENDING',
        unlinkedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'inviteCodes', inviteCode), {
        code: inviteCode,
        coupleId,
        partnerAId: uid,
        partnerAName: safeName,
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(userRef, {
        id: uid,
        displayName: safeName,
        coachingDirectness: 3,
        intakeCompleted: false,
        activeCoupleId: coupleId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'users', uid, 'privateChats', 'intake_welcome'), {
        id: 'intake_welcome',
        ownerId: uid,
        channel: 'INTAKE',
        role: 'assistant',
        text: `Welcome to Attune, ${safeName}. Everything in this private space stays locked to your account. When you are ready, speak or type a few words about what tends to happen in your body or thoughts when tension comes up at home—or head straight to Couple Linking to share your 6-character code.`,
        modality: null,
        pedagogicalPushback: null,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'users', uid, 'privateChats', 'coach_welcome'), {
        id: 'coach_welcome',
        ownerId: uid,
        channel: 'COACH',
        role: 'assistant',
        text: `Hi ${safeName} — I am your private 1-on-1 relationship coach. Nothing you say here is ever shown to your partner. You can vent freely, rehearse a softened conversation starter, or reflect on a hard moment whenever you need.`,
        modality: null,
        pedagogicalPushback: null,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'users', uid, 'microCheckIns', 'checkin_welcome'), {
        id: 'checkin_welcome',
        ownerId: uid,
        question:
          'When a tense conversation comes up, what helps you stay grounded first?',
        options: [
          'Hearing that we are on the same team',
          'Taking a short breathing pause before replying',
          'Focusing on one concrete topic at a time',
          'Having a clear plan for when we will finish talking',
        ],
        selectedAnswer: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      this.activeCoupleIdCache.set(uid, coupleId);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }

  /**
   * Real-time Firestore subscription with hard owner-level isolation and automatic
   * couple-space switching when Partner B links or triggers 1-Tap Unlink.
   */
  subscribeToScopedSnapshot(
    viewerUserId: string,
    onUpdate: (payload: {
      snapshot: ScopedViewerSnapshot;
      ledger: AuditLedgerSnapshot;
    }) => void,
    onError: (err: Error) => void
  ): Unsubscribe {
    let viewer: UserProfile | null = null;
    let activeCoupleId: string | null = null;
    let coupleRaw: DocumentData | null = null;

    let vaultItems: PrivateVaultItem[] = [];
    let rawVents: RawPrivateVent[] = [];
    let privateChats: PrivateChatMessage[] = [];
    let microCheckIns: MicroCheckIn[] = [];

    let ownCards: SharedManualCard[] = [];
    let approvedCards: SharedManualCard[] = [];
    let incomingProposals: PartnerProfileProposal[] = [];
    let outgoingProposals: PartnerProfileProposal[] = [];
    let threads: ConflictThread[] = [];
    let turns: CuratedSharedTurn[] = [];
    let insights: SharedMediatorInsight[] = [];
    let ownRituals: PositiveRitual[] = [];
    let sharedRituals: PositiveRitual[] = [];

    let coupleUnsubs: Unsubscribe[] = [];
    let coupleDocUnsub: Unsubscribe | null = null;
    let subscribedSubcollectionKey: string | null = null;

    const emit = () => {
      if (!viewer) return;

      const coupleLink = coupleRaw ? toCoupleLink(coupleRaw) : null;
      const isActivelyLinked = coupleLink?.status === 'ACTIVE';

      let partner: UserProfile | null = null;
      if (coupleLink && isActivelyLinked && coupleRaw) {
        const isPartnerA = coupleLink.partnerAId === viewerUserId;
        const partnerId = isPartnerA ? coupleLink.partnerBId : coupleLink.partnerAId;
        const partnerName = isPartnerA
          ? String(coupleRaw.partnerBName || 'Partner')
          : String(coupleRaw.partnerAName || 'Partner');
        if (partnerId) {
          partner = {
            id: partnerId,
            displayName: partnerName,
            coachingDirectness: 3,
            intakeCompleted: false,
            createdAt: coupleLink.createdAt,
          };
        }
      }

      const mergedRitualsMap = new Map<string, PositiveRitual>();
      for (const r of [...ownRituals, ...sharedRituals]) {
        if (r.authorId === viewerUserId || (isActivelyLinked && r.sharedWithPartner)) {
          mergedRitualsMap.set(r.id, r);
        }
      }

      const partnerApprovedManualCards = isActivelyLinked
        ? approvedCards.filter(
            (c) => c.ownerId !== viewerUserId && c.approvedByOwner
          )
        : [];

      const activeVault = vaultItems
        .filter((v) => !v.deletedByUser && v.category !== 'OVERRIDDEN_TRAIT')
        .sort((a, b) => b.confidenceWeight - a.confidenceWeight);

      const overriddenVault = vaultItems.filter(
        (v) => v.deletedByUser || v.category === 'OVERRIDDEN_TRAIT'
      );

      const isCoupleAllowed =
        coupleLink &&
        (coupleLink.status === 'ACTIVE' ||
          (coupleLink.status === 'PENDING' &&
            coupleLink.partnerAId === viewerUserId));

      const snapshot: ScopedViewerSnapshot = {
        viewer,
        partner,
        coupleLink,
        ownVaultItems: activeVault,
        ownOverriddenTraits: overriddenVault,
        ownManualCards: isCoupleAllowed ? ownCards : [],
        partnerApprovedManualCards,
        incomingProposals: isActivelyLinked ? incomingProposals : [],
        outgoingProposals: isActivelyLinked ? outgoingProposals : [],
        threads: isCoupleAllowed
          ? [...threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          : [],
        ownRawVents: [...rawVents].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        ),
        visibleSharedTurns: isCoupleAllowed
          ? [...turns].sort((a, b) => a.turnNumber - b.turnNumber)
          : [],
        mediatorInsights: isCoupleAllowed ? insights : [],
        positiveRituals: isCoupleAllowed
          ? Array.from(mergedRitualsMap.values()).sort((a, b) =>
              b.createdAt.localeCompare(a.createdAt)
            )
          : [],
        ownPrivateChats: [...privateChats].sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt)
        ),
        ownMicroCheckIns: [...microCheckIns].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        ),
      };

      onUpdate({ snapshot, ledger: buildAuditLedger(snapshot) });
    };

    const clearCoupleSubcollections = () => {
      coupleUnsubs.forEach((u) => u());
      coupleUnsubs = [];
      subscribedSubcollectionKey = null;
      ownCards = [];
      approvedCards = [];
      incomingProposals = [];
      outgoingProposals = [];
      threads = [];
      turns = [];
      insights = [];
      ownRituals = [];
      sharedRituals = [];
    };

    const subscribeCoupleSubcollections = (
      coupleId: string,
      status: CoupleLink['status'],
      partnerAId: string
    ) => {
      const key = `${coupleId}:${status}`;
      if (subscribedSubcollectionKey === key) return;
      clearCoupleSubcollections();

      const allowed =
        status === 'ACTIVE' || (status === 'PENDING' && partnerAId === viewerUserId);
      if (!allowed) {
        emit();
        return;
      }

      subscribedSubcollectionKey = key;

      const wrapErr = (path: string) => (err: Error) => {
        try {
          handleFirestoreError(err, OperationType.LIST, path);
        } catch (wrapped) {
          onError(wrapped as Error);
        }
      };

      // Own manual cards
      coupleUnsubs.push(
        onSnapshot(
          query(
            collection(db, 'couples', coupleId, 'manualCards'),
            where('ownerId', '==', viewerUserId),
            limit(50)
          ),
          (snap) => {
            ownCards = snap.docs.map((d) => toManualCard(d.data()));
            emit();
          },
          wrapErr(`couples/${coupleId}/manualCards`)
        )
      );

      // Partner approved manual cards + Proposals (only when ACTIVE)
      if (status === 'ACTIVE') {
        coupleUnsubs.push(
          onSnapshot(
            query(
              collection(db, 'couples', coupleId, 'manualCards'),
              where('approvedByOwner', '==', true),
              limit(50)
            ),
            (snap) => {
              approvedCards = snap.docs.map((d) => toManualCard(d.data()));
              emit();
            },
            wrapErr(`couples/${coupleId}/manualCards`)
          )
        );

        coupleUnsubs.push(
          onSnapshot(
            query(
              collection(db, 'couples', coupleId, 'proposals'),
              where('recipientId', '==', viewerUserId),
              limit(50)
            ),
            (snap) => {
              incomingProposals = snap.docs.map((d) => toProposal(d.data()));
              emit();
            },
            wrapErr(`couples/${coupleId}/proposals`)
          )
        );

        coupleUnsubs.push(
          onSnapshot(
            query(
              collection(db, 'couples', coupleId, 'proposals'),
              where('proposerId', '==', viewerUserId),
              limit(50)
            ),
            (snap) => {
              outgoingProposals = snap.docs.map((d) => toProposal(d.data()));
              emit();
            },
            wrapErr(`couples/${coupleId}/proposals`)
          )
        );
      }

      // Threads
      coupleUnsubs.push(
        onSnapshot(
          query(
            collection(db, 'couples', coupleId, 'threads'),
            where('coupleId', '==', coupleId),
            limit(50)
          ),
          (snap) => {
            threads = snap.docs.map((d) => toThread(d.data()));
            emit();
          },
          wrapErr(`couples/${coupleId}/threads`)
        )
      );

      // Shared Curated Turns
      coupleUnsubs.push(
        onSnapshot(
          query(
            collection(db, 'couples', coupleId, 'turns'),
            where('coupleId', '==', coupleId),
            limit(100)
          ),
          (snap) => {
            turns = snap.docs.map((d) => toTurn(d.data()));
            emit();
          },
          wrapErr(`couples/${coupleId}/turns`)
        )
      );

      // Shared Mediator Insights
      coupleUnsubs.push(
        onSnapshot(
          query(
            collection(db, 'couples', coupleId, 'insights'),
            where('coupleId', '==', coupleId),
            limit(50)
          ),
          (snap) => {
            insights = snap.docs.map((d) => toInsight(d.data()));
            emit();
          },
          wrapErr(`couples/${coupleId}/insights`)
        )
      );

      // Own Rituals
      coupleUnsubs.push(
        onSnapshot(
          query(
            collection(db, 'couples', coupleId, 'rituals'),
            where('authorId', '==', viewerUserId),
            limit(50)
          ),
          (snap) => {
            ownRituals = snap.docs.map((d) => toRitual(d.data()));
            emit();
          },
          wrapErr(`couples/${coupleId}/rituals`)
        )
      );

      // Partner Shared Rituals
      coupleUnsubs.push(
        onSnapshot(
          query(
            collection(db, 'couples', coupleId, 'rituals'),
            where('sharedWithPartner', '==', true),
            limit(50)
          ),
          (snap) => {
            sharedRituals = snap.docs.map((d) => toRitual(d.data()));
            emit();
          },
          wrapErr(`couples/${coupleId}/rituals`)
        )
      );
    };

    const rootUnsubs: Unsubscribe[] = [];

    const wrapPrivateErr = (path: string) => (err: Error) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    };

    // 1. User account listener (drives couple subscription)
    rootUnsubs.push(
      onSnapshot(
        doc(db, 'users', viewerUserId),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          viewer = toUserProfile(data);
          const nextCoupleId = (data.activeCoupleId as string | null) ?? null;
          this.activeCoupleIdCache.set(viewerUserId, nextCoupleId);

          if (nextCoupleId !== activeCoupleId) {
            activeCoupleId = nextCoupleId;
            if (coupleDocUnsub) {
              coupleDocUnsub();
              coupleDocUnsub = null;
            }
            clearCoupleSubcollections();
            coupleRaw = null;

            if (nextCoupleId) {
              coupleDocUnsub = onSnapshot(
                doc(db, 'couples', nextCoupleId),
                (cSnap) => {
                  if (!cSnap.exists()) {
                    coupleRaw = null;
                    this.coupleDocCache.set(nextCoupleId, null);
                    clearCoupleSubcollections();
                    emit();
                    return;
                  }
                  const cData = cSnap.data();
                  coupleRaw = cData;
                  this.coupleDocCache.set(nextCoupleId, cData);
                  subscribeCoupleSubcollections(
                    nextCoupleId,
                    cData.status as CoupleLink['status'],
                    String(cData.partnerAId)
                  );
                  emit();
                },
                (err) => {
                  try {
                    handleFirestoreError(
                      err,
                      OperationType.GET,
                      `couples/${nextCoupleId}`
                    );
                  } catch (wrapped) {
                    onError(wrapped as Error);
                  }
                }
              );
            }
          }
          emit();
        },
        (err) => {
          try {
            handleFirestoreError(
              err,
              OperationType.GET,
              `users/${viewerUserId}`
            );
          } catch (wrapped) {
            onError(wrapped as Error);
          }
        }
      )
    );

    // 2. Private Tier 1 Vault Items
    rootUnsubs.push(
      onSnapshot(
        query(
          collection(db, 'users', viewerUserId, 'vaultItems'),
          where('ownerId', '==', viewerUserId),
          limit(100)
        ),
        (snap) => {
          vaultItems = snap.docs.map((d) => toVaultItem(d.data()));
          emit();
        },
        wrapPrivateErr(`users/${viewerUserId}/vaultItems`)
      )
    );

    // 3. Private Raw Conflict Vents
    rootUnsubs.push(
      onSnapshot(
        query(
          collection(db, 'users', viewerUserId, 'rawVents'),
          where('ownerId', '==', viewerUserId),
          limit(100)
        ),
        (snap) => {
          rawVents = snap.docs.map((d) => toRawVent(d.data()));
          emit();
        },
        wrapPrivateErr(`users/${viewerUserId}/rawVents`)
      )
    );

    // 4. Private Coach & Intake Chats
    rootUnsubs.push(
      onSnapshot(
        query(
          collection(db, 'users', viewerUserId, 'privateChats'),
          where('ownerId', '==', viewerUserId),
          limit(100)
        ),
        (snap) => {
          privateChats = snap.docs.map((d) => toPrivateChat(d.data()));
          emit();
        },
        wrapPrivateErr(`users/${viewerUserId}/privateChats`)
      )
    );

    // 5. Private Micro Check-Ins
    rootUnsubs.push(
      onSnapshot(
        query(
          collection(db, 'users', viewerUserId, 'microCheckIns'),
          where('ownerId', '==', viewerUserId),
          limit(50)
        ),
        (snap) => {
          microCheckIns = snap.docs.map((d) => toMicroCheckIn(d.data()));
          emit();
        },
        wrapPrivateErr(`users/${viewerUserId}/microCheckIns`)
      )
    );

    return () => {
      rootUnsubs.forEach((u) => u());
      if (coupleDocUnsub) coupleDocUnsub();
      clearCoupleSubcollections();
    };
  }

  async getScopedSnapshot(viewerUserId: string): Promise<ScopedViewerSnapshot> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const unsub = this.subscribeToScopedSnapshot(
        viewerUserId,
        ({ snapshot }) => {
          if (!settled) {
            settled = true;
            unsub();
            resolve(snapshot);
          }
        },
        (err) => {
          if (!settled) {
            settled = true;
            unsub();
            reject(err);
          }
        }
      );
    });
  }

  async getAuditLedger(viewerUserId: string): Promise<AuditLedgerSnapshot> {
    const snapshot = await this.getScopedSnapshot(viewerUserId);
    return buildAuditLedger(snapshot);
  }

  async upsertUser(user: UserProfile): Promise<void> {
    const path = `users/${user.id}`;
    const ref = doc(db, 'users', user.id);
    try {
      const snap = await getDoc(ref);
      const safeName = clampStr(user.displayName, 80) || 'Partner';
      const directness = Math.max(1, Math.min(5, Math.round(user.coachingDirectness)));
      if (snap.exists()) {
        await updateDoc(ref, {
          displayName: safeName,
          coachingDirectness: directness,
          intakeCompleted: Boolean(user.intakeCompleted),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: user.id,
          displayName: safeName,
          coachingDirectness: directness,
          intakeCompleted: Boolean(user.intakeCompleted),
          activeCoupleId: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async updateCoachingDirectness(userId: string, directness: number): Promise<void> {
    const path = `users/${userId}`;
    try {
      await updateDoc(doc(db, 'users', userId), {
        coachingDirectness: Math.max(1, Math.min(5, Math.round(directness))),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async markIntakeCompleted(userId: string): Promise<void> {
    const path = `users/${userId}`;
    try {
      await updateDoc(doc(db, 'users', userId), {
        intakeCompleted: true,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async createFreshCoupleInvite(
    userId: string,
    displayName: string
  ): Promise<CoupleLink> {
    const safeName = clampStr(displayName, 80) || 'Partner';
    const coupleId = sanitizeId(`couple_${userId.slice(0, 10)}_${Date.now()}`);
    const inviteCode = generateInviteCode();
    const path = `couples/${coupleId}`;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'couples', coupleId), {
        id: coupleId,
        partnerAId: userId,
        partnerAName: safeName,
        partnerBId: null,
        partnerBName: null,
        inviteCode,
        status: 'PENDING',
        unlinkedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'inviteCodes', inviteCode), {
        code: inviteCode,
        coupleId,
        partnerAId: userId,
        partnerAName: safeName,
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', userId), {
        displayName: safeName,
        activeCoupleId: coupleId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      this.activeCoupleIdCache.set(userId, coupleId);
      return {
        id: coupleId,
        partnerAId: userId,
        partnerBId: null,
        inviteCode,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        unlinkedAt: null,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  async createOrJoinCoupleByCode(
    userId: string,
    displayName: string,
    inviteCode: string
  ): Promise<CoupleLink> {
    const normalized = inviteCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(normalized)) {
      throw new Error(
        'Please enter a valid 6-character invite code (letters and numbers only).'
      );
    }

    const codeRef = doc(db, 'inviteCodes', normalized);
    let codeSnap;
    try {
      codeSnap = await getDoc(codeRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `inviteCodes/${normalized}`);
    }

    if (!codeSnap.exists()) {
      throw new Error(
        `Invite code "${normalized}" was not found. Double-check the 6 characters with your partner.`
      );
    }

    const codeData = codeSnap.data();
    if (codeData.status !== 'PENDING') {
      throw new Error(
        'That invite code has already been claimed or revoked. Ask your partner for a fresh code.'
      );
    }
    if (codeData.partnerAId === userId) {
      throw new Error(
        'That is your own invite code — share it with your partner so they can sign in with their Google account and enter it.'
      );
    }

    const coupleId = String(codeData.coupleId);
    const safeName = clampStr(displayName, 80) || 'Partner';

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'couples', coupleId), {
        partnerBId: userId,
        partnerBName: safeName,
        status: 'ACTIVE',
        updatedAt: serverTimestamp(),
      });
      batch.update(codeRef, {
        status: 'CLAIMED',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', userId), {
        displayName: safeName,
        activeCoupleId: coupleId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      this.activeCoupleIdCache.set(userId, coupleId);

      return {
        id: coupleId,
        partnerAId: String(codeData.partnerAId),
        partnerBId: userId,
        inviteCode: normalized,
        status: 'ACTIVE',
        createdAt: toIso(codeData.createdAt),
        unlinkedAt: null,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `couples/${coupleId}`);
    }
  }

  async unlinkCouple(viewerUserId: string): Promise<void> {
    const coupleId = await this.resolveActiveCoupleId(viewerUserId);
    if (!coupleId) return;
    const path = `couples/${coupleId}`;
    try {
      await updateDoc(doc(db, 'couples', coupleId), {
        status: 'UNLINKED',
        unlinkedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async upsertVaultItem(ownerId: string, item: PrivateVaultItem): Promise<void> {
    const itemId = sanitizeId(item.id);
    const path = `users/${ownerId}/vaultItems/${itemId}`;
    const ref = doc(db, 'users', ownerId, 'vaultItems', itemId);
    const keywords = (
      item.keywords && item.keywords.length > 0
        ? item.keywords
        : extractTraitKeywords(`${item.title} ${item.content}`)
    ).slice(0, 10);

    try {
      const existing = await getDoc(ref);
      const base = {
        id: itemId,
        ownerId,
        category: item.category,
        title: clampStr(item.title, 180) || 'Reflection',
        content: clampStr(item.content, 2000) || '—',
        confidenceWeight: Math.max(0, Math.min(1, Number(item.confidenceWeight ?? 0.8))),
        lastReinforcedAt: clampStr(
          item.lastReinforcedAt || new Date().toISOString(),
          40
        ),
        deletedByUser: Boolean(item.deletedByUser),
        graduatedAt: item.graduatedAt ? clampStr(item.graduatedAt, 40) : null,
        keywords: keywords.map((k) => clampStr(k, 60)).filter(Boolean),
      };

      if (existing.exists()) {
        await updateDoc(ref, {
          category: base.category,
          title: base.title,
          content: base.content,
          confidenceWeight: base.confidenceWeight,
          lastReinforcedAt: base.lastReinforcedAt,
          deletedByUser: base.deletedByUser,
          graduatedAt: base.graduatedAt,
          keywords: base.keywords,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...base,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async softDeleteVaultItemAsOverridden(
    ownerId: string,
    itemId: string
  ): Promise<void> {
    const safeId = sanitizeId(itemId);
    const path = `users/${ownerId}/vaultItems/${safeId}`;
    const ref = doc(db, 'users', ownerId, 'vaultItems', safeId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const data = snap.data();
      const keywords = Array.isArray(data.keywords) && data.keywords.length > 0
        ? data.keywords.slice(0, 10)
        : extractTraitKeywords(`${data.title} ${data.content}`).slice(0, 10);
      await updateDoc(ref, {
        deletedByUser: true,
        category: 'OVERRIDDEN_TRAIT',
        keywords,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async graduateVaultItem(ownerId: string, itemId: string): Promise<void> {
    const safeId = sanitizeId(itemId);
    const path = `users/${ownerId}/vaultItems/${safeId}`;
    try {
      await updateDoc(doc(db, 'users', ownerId, 'vaultItems', safeId), {
        graduatedAt: new Date().toISOString(),
        confidenceWeight: 0.1,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async upsertManualCard(
    ownerId: string,
    card: SharedManualCard
  ): Promise<void> {
    const coupleId = await this.resolveActiveCoupleId(ownerId);
    if (!coupleId) return;
    const cardId = sanitizeId(card.id);
    const path = `couples/${coupleId}/manualCards/${cardId}`;
    const ref = doc(db, 'couples', coupleId, 'manualCards', cardId);
    try {
      const existing = await getDoc(ref);
      const title = clampStr(card.title, 160) || 'Manual Card';
      const body = clampStr(card.body, 2000) || '—';
      if (existing.exists()) {
        await updateDoc(ref, {
          cardType: card.cardType,
          title,
          body,
          approvedByOwner: Boolean(card.approvedByOwner),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: cardId,
          ownerId,
          coupleId,
          cardType: card.cardType,
          title,
          body,
          approvedByOwner: Boolean(card.approvedByOwner),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async deleteManualCard(ownerId: string, cardId: string): Promise<void> {
    const coupleId = await this.resolveActiveCoupleId(ownerId);
    if (!coupleId) return;
    const safeId = sanitizeId(cardId);
    const path = `couples/${coupleId}/manualCards/${safeId}`;
    try {
      await deleteDoc(doc(db, 'couples', coupleId, 'manualCards', safeId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async submitPartnerProposal(
    proposerId: string,
    proposal: PartnerProfileProposal
  ): Promise<void> {
    const coupleId = await this.resolveActiveCoupleId(proposerId);
    if (!coupleId) return;
    const proposalId = sanitizeId(proposal.id);
    const path = `couples/${coupleId}/proposals/${proposalId}`;
    try {
      await setDoc(doc(db, 'couples', coupleId, 'proposals', proposalId), {
        id: proposalId,
        coupleId,
        proposerId,
        recipientId: proposal.recipientId,
        proposedObservation: clampStr(proposal.proposedObservation, 1500),
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  async resolvePartnerProposal(
    recipientId: string,
    proposalId: string,
    decision: 'APPROVED' | 'DECLINED',
    editedObservation?: string
  ): Promise<void> {
    const coupleId = await this.resolveActiveCoupleId(recipientId);
    if (!coupleId) return;
    const safeId = sanitizeId(proposalId);
    const path = `couples/${coupleId}/proposals/${safeId}`;
    const ref = doc(db, 'couples', coupleId, 'proposals', safeId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const data = snap.data();

      await updateDoc(ref, {
        status: decision,
        updatedAt: serverTimestamp(),
      });

      if (decision === 'APPROVED') {
        const finalText = clampStr(
          editedObservation?.trim() || String(data.proposedObservation),
          2000
        );
        await this.upsertVaultItem(recipientId, {
          id: sanitizeId(`vault_prop_${Date.now()}`),
          ownerId: recipientId,
          category: 'COACH_NOTE',
          title: 'Partner Observation (Approved by You)',
          content: finalText,
          confidenceWeight: 0.78,
          lastReinforcedAt: new Date().toISOString(),
          deletedByUser: false,
          graduatedAt: null,
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async upsertConflictThread(
    viewerUserId: string,
    thread: ConflictThread
  ): Promise<void> {
    const coupleId = await this.resolveActiveCoupleId(viewerUserId);
    if (!coupleId) return;
    const threadId = sanitizeId(thread.id);
    const path = `couples/${coupleId}/threads/${threadId}`;
    const ref = doc(db, 'couples', coupleId, 'threads', threadId);
    const safeTags = (thread.topicTags ?? [])
      .map((t) => clampStr(t, 60))
      .filter(Boolean)
      .slice(0, 10);

    try {
      const existing = await getDoc(ref);
      if (existing.exists()) {
        await updateDoc(ref, {
          title: clampStr(thread.title, 200) || 'Conversation',
          topicTags: safeTags,
          isPerpetualIbctMode: Boolean(thread.isPerpetualIbctMode),
          perpetualDetectionReason: thread.perpetualDetectionReason
            ? clampStr(thread.perpetualDetectionReason, 1000)
            : null,
          status: thread.status,
          closureArtifact: thread.closureArtifact ?? null,
          followupDueAt: thread.followupDueAt
            ? clampStr(thread.followupDueAt, 40)
            : null,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: threadId,
          coupleId,
          createdBy: viewerUserId,
          title: clampStr(thread.title, 200) || 'Conversation',
          topicTags: safeTags,
          isPerpetualIbctMode: Boolean(thread.isPerpetualIbctMode),
          perpetualDetectionReason: thread.perpetualDetectionReason
            ? clampStr(thread.perpetualDetectionReason, 1000)
            : null,
          status: thread.status,
          closureArtifact: thread.closureArtifact ?? null,
          followupDueAt: thread.followupDueAt
            ? clampStr(thread.followupDueAt, 40)
            : null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async saveRawPrivateVent(
    ownerId: string,
    vent: RawPrivateVent
  ): Promise<void> {
    const ventId = sanitizeId(vent.id);
    const path = `users/${ownerId}/rawVents/${ventId}`;
    try {
      await setDoc(doc(db, 'users', ownerId, 'rawVents', ventId), {
        id: ventId,
        threadId: sanitizeId(vent.threadId),
        ownerId,
        inputModality: vent.inputModality,
        arousalLevel: Math.max(1, Math.min(10, Math.round(vent.arousalLevel))),
        rawTranscript: clampStr(vent.rawTranscript, 8000) || '—',
        safetyRegime: vent.safetyRegime,
        privateCoachingFeedback: vent.privateCoachingFeedback ?? {},
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  async upsertCuratedSharedTurn(
    actorId: string,
    turn: CuratedSharedTurn
  ): Promise<void> {
    const coupleId = await this.resolveActiveCoupleId(actorId);
    if (!coupleId) return;
    const turnId = sanitizeId(turn.id);
    const path = `couples/${coupleId}/turns/${turnId}`;
    const ref = doc(db, 'couples', coupleId, 'turns', turnId);
    try {
      const existing = await getDoc(ref);
      if (existing.exists()) {
        const data = existing.data();
        if (data.authorId === actorId) {
          await updateDoc(ref, {
            layeredSummary: turn.layeredSummary,
            authorApprovedAt: clampStr(
              turn.authorApprovedAt || new Date().toISOString(),
              40
            ),
            updatedAt: serverTimestamp(),
          });
        } else {
          // Partner Tier 2 update: ONLY Empathy Gate reflection fields
          await updateDoc(ref, {
            empathyReflectionByPartner: turn.empathyReflectionByPartner
              ? clampStr(turn.empathyReflectionByPartner, 2500)
              : null,
            empathyVerified: Boolean(turn.empathyVerified),
            empathyFeedback: turn.empathyFeedback
              ? clampStr(turn.empathyFeedback, 1000)
              : null,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        await setDoc(ref, {
          id: turnId,
          threadId: sanitizeId(turn.threadId),
          coupleId,
          authorId: actorId,
          turnNumber: Math.max(1, Math.min(500, Math.round(turn.turnNumber))),
          layeredSummary: turn.layeredSummary,
          requiresEmpathyGate: Boolean(turn.requiresEmpathyGate),
          empathyReflectionByPartner: turn.empathyReflectionByPartner
            ? clampStr(turn.empathyReflectionByPartner, 2500)
            : null,
          empathyVerified: Boolean(turn.empathyVerified),
          empathyFeedback: turn.empathyFeedback
            ? clampStr(turn.empathyFeedback, 1000)
            : null,
          authorApprovedAt: clampStr(
            turn.authorApprovedAt || new Date().toISOString(),
            40
          ),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async upsertMediatorInsight(
    viewerUserId: string,
    insight: SharedMediatorInsight
  ): Promise<void> {
    const coupleId = await this.resolveActiveCoupleId(viewerUserId);
    if (!coupleId) return;
    const threadId = sanitizeId(insight.threadId);
    const path = `couples/${coupleId}/insights/${threadId}`;
    const ref = doc(db, 'couples', coupleId, 'insights', threadId);
    try {
      const existing = await getDoc(ref);
      const suggestedPaths = (insight.suggestedPaths ?? []).slice(0, 8);

      if (existing.exists()) {
        await updateDoc(ref, {
          issueInsight: clampStr(insight.issueInsight, 2500) || '—',
          processInsight: clampStr(insight.processInsight, 2500) || '—',
          perpetualPatternSummary: insight.perpetualPatternSummary
            ? clampStr(insight.perpetualPatternSummary, 1500)
            : null,
          suggestedPaths,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: sanitizeId(insight.id || `insight_${threadId}`),
          threadId,
          coupleId,
          issueInsight: clampStr(insight.issueInsight, 2500) || '—',
          processInsight: clampStr(insight.processInsight, 2500) || '—',
          perpetualPatternSummary: insight.perpetualPatternSummary
            ? clampStr(insight.perpetualPatternSummary, 1500)
            : null,
          suggestedPaths,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async upsertPositiveRitual(
    actorId: string,
    ritual: PositiveRitual
  ): Promise<void> {
    const coupleId = await this.resolveActiveCoupleId(actorId);
    if (!coupleId) return;
    const ritualId = sanitizeId(ritual.id);
    const path = `couples/${coupleId}/rituals/${ritualId}`;
    const ref = doc(db, 'couples', coupleId, 'rituals', ritualId);
    try {
      const existing = await getDoc(ref);
      if (existing.exists()) {
        const data = existing.data();
        if (data.authorId === actorId) {
          await updateDoc(ref, {
            payload: ritual.payload ?? {},
            sharedWithPartner: Boolean(ritual.sharedWithPartner),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            payload: ritual.payload ?? {},
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        await setDoc(ref, {
          id: ritualId,
          coupleId,
          authorId: actorId,
          ritualType: ritual.ritualType,
          payload: ritual.payload ?? {},
          sharedWithPartner: Boolean(ritual.sharedWithPartner),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async appendPrivateChat(
    ownerId: string,
    message: PrivateChatMessage
  ): Promise<void> {
    const chatId = sanitizeId(message.id);
    const path = `users/${ownerId}/privateChats/${chatId}`;
    try {
      await setDoc(doc(db, 'users', ownerId, 'privateChats', chatId), {
        id: chatId,
        ownerId,
        channel: message.channel,
        role: message.role,
        text: clampStr(message.text, 6000) || '—',
        modality: message.modality ?? null,
        pedagogicalPushback: message.pedagogicalPushback ?? null,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  async answerMicroCheckIn(
    ownerId: string,
    checkInId: string,
    answer: string
  ): Promise<void> {
    const safeId = sanitizeId(checkInId);
    const path = `users/${ownerId}/microCheckIns/${safeId}`;
    try {
      await updateDoc(doc(db, 'users', ownerId, 'microCheckIns', safeId), {
        selectedAnswer: clampStr(answer, 300),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async exportUserData(viewerUserId: string): Promise<Record<string, unknown>> {
    const snapshot = await this.getScopedSnapshot(viewerUserId);
    return {
      exportedAt: new Date().toISOString(),
      storageAdapter: this.adapterName,
      privacyNotice:
        'Contains ONLY your private vault records and approved shared items. Never includes your partner’s private vault or raw vents.',
      account: snapshot.viewer,
      coupleLink: snapshot.coupleLink,
      privateVaultItems: snapshot.ownVaultItems,
      archivedOverriddenTraits: snapshot.ownOverriddenTraits,
      ownRawVents: snapshot.ownRawVents,
      ownPrivateChats: snapshot.ownPrivateChats,
      ownManualCards: snapshot.ownManualCards,
      approvedSharedTurns: snapshot.visibleSharedTurns,
      sharedRituals: snapshot.positiveRituals,
    };
  }

  async wipeHistory(
    viewerUserId: string,
    scope: 'SHARED' | 'PERSONAL'
  ): Promise<void> {
    try {
      if (scope === 'PERSONAL') {
        const subcollections = [
          'vaultItems',
          'rawVents',
          'privateChats',
          'microCheckIns',
        ] as const;
        for (const sub of subcollections) {
          const snap = await getDocs(
            query(
              collection(db, 'users', viewerUserId, sub),
              where('ownerId', '==', viewerUserId),
              limit(100)
            )
          );
          const batch = writeBatch(db);
          snap.docs.forEach((d) => batch.delete(d.ref));
          if (!snap.empty) await batch.commit();
        }
        return;
      }

      const coupleId = await this.resolveActiveCoupleId(viewerUserId);
      if (!coupleId) return;

      // Delete own authored turns, own rituals, insights, and threads
      const [ownTurnsSnap, ownRitualsSnap, insightsSnap, threadsSnap] =
        await Promise.all([
          getDocs(
            query(
              collection(db, 'couples', coupleId, 'turns'),
              where('coupleId', '==', coupleId),
              limit(100)
            )
          ),
          getDocs(
            query(
              collection(db, 'couples', coupleId, 'rituals'),
              where('authorId', '==', viewerUserId),
              limit(100)
            )
          ),
          getDocs(
            query(
              collection(db, 'couples', coupleId, 'insights'),
              where('coupleId', '==', coupleId),
              limit(50)
            )
          ),
          getDocs(
            query(
              collection(db, 'couples', coupleId, 'threads'),
              where('coupleId', '==', coupleId),
              limit(50)
            )
          ),
        ]);

      const batch = writeBatch(db);
      ownTurnsSnap.docs.forEach((d) => {
        if (d.data().authorId === viewerUserId) batch.delete(d.ref);
      });
      ownRitualsSnap.docs.forEach((d) => batch.delete(d.ref));
      insightsSnap.docs.forEach((d) => batch.delete(d.ref));
      threadsSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        scope === 'PERSONAL' ? `users/${viewerUserId}` : 'couples'
      );
    }
  }

  async seedState(_state: AttuneDatabaseState): Promise<void> {
    // Live Firestore mode never overwrites real user accounts with demo seed data.
  }
}
