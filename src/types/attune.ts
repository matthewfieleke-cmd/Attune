export type SafetyRegime = 'GREEN' | 'AMBER' | 'RED';

export type VaultCategory =
  | 'ATTACHMENT'
  | 'TRIGGER'
  | 'STRENGTH'
  | 'BLIND_SPOT'
  | 'COACH_NOTE'
  | 'OVERRIDDEN_TRAIT';

export type ManualCardType =
  | 'STRENGTHS_UNDER_STRESS'
  | 'HARD_CONVERSATIONS'
  | 'REACTIVITY_TRANSLATION'
  | 'BEST_REPAIR';

export type CoupleLinkStatus = 'PENDING' | 'ACTIVE' | 'UNLINKED';

export type ThreadStatus =
  | 'INTAKE'
  | 'EMPATHY_GATE'
  | 'DIALOGUE'
  | 'SOLUTIONS'
  | 'RESOLVED_ASYNC'
  | 'BRIDGED_OFFLINE'
  | 'PAUSED_INDIVIDUAL';

export type InputModality = 'VOICE' | 'TEXT' | 'CHIPS';

export type RitualType = 'PULSE' | 'APPRECIATION' | 'CURIOSITY';

export interface UserProfile {
  id: string;
  displayName: string;
  coachingDirectness: number; // 1 = Gentle & Grounding .. 5 = Crisp & Candid
  intakeCompleted: boolean;
  createdAt: string;
}

export interface CoupleLink {
  id: string;
  partnerAId: string;
  partnerBId: string | null;
  inviteCode: string;
  status: CoupleLinkStatus;
  createdAt: string;
  unlinkedAt: string | null;
}

export interface PrivateVaultItem {
  id: string;
  ownerId: string;
  category: VaultCategory;
  title: string;
  content: string;
  confidenceWeight: number; // 0..1 base weight before exponential recency decay
  lastReinforcedAt: string;
  deletedByUser: boolean;
  graduatedAt?: string | null;
  keywords?: string[];
}

export interface SharedManualCard {
  id: string;
  ownerId: string;
  coupleId: string | null;
  cardType: ManualCardType;
  title: string;
  body: string;
  approvedByOwner: boolean;
  updatedAt?: string;
}

export interface PartnerProfileProposal {
  id: string;
  coupleId: string;
  proposerId: string;
  recipientId: string;
  proposedObservation: string;
  status: 'PENDING' | 'APPROVED' | 'DECLINED';
  createdAt: string;
}

export interface LayeredSummary {
  steelMannedContext: string;
  vulnerableFeelingsAndNeed: string;
  sharedValueUnderneath: string;
  equalizerNote?: string;
  antiControlFlag?: {
    flagged: boolean;
    reason: string;
    autonomyBoundaryNote: string;
  };
}

export interface PrivateCoachingFeedback {
  reflection: string;
  safetyRegime: SafetyRegime;
  safetyRationale: string;
  speakerProtectionApplied: boolean;
  strippedRiskCategories: string[];
  pedagogicalPushback?: {
    triggeredTraitTitle: string;
    socraticQuestion: string;
    microSkillLesson: string;
  } | null;
  redModeSupport?: {
    realityTestingNote: string;
    autonomyValidation: string;
    nextSteps: string[];
  } | null;
}

export interface RawPrivateVent {
  id: string;
  threadId: string;
  ownerId: string;
  inputModality: InputModality;
  arousalLevel: number; // 1..10
  rawTranscript: string;
  safetyRegime: SafetyRegime;
  privateCoachingFeedback: PrivateCoachingFeedback;
  createdAt: string;
}

export interface CuratedSharedTurn {
  id: string;
  threadId: string;
  coupleId: string | null;
  authorId: string;
  turnNumber: number;
  layeredSummary: LayeredSummary;
  requiresEmpathyGate: boolean;
  empathyReflectionByPartner: string | null;
  empathyVerified: boolean;
  empathyFeedback?: string | null;
  authorApprovedAt: string | null;
  createdAt: string;
}

export interface SuggestedPath {
  id: string;
  mode: 'SOLVABLE' | 'IBCT_ACCEPTANCE';
  title: string;
  description: string;
  partnerAStep: string;
  partnerBStep: string;
  durationLabel: string;
}

export interface SharedMediatorInsight {
  id: string;
  threadId: string;
  coupleId: string | null;
  issueInsight: string;
  processInsight: string;
  perpetualPatternSummary?: string | null;
  suggestedPaths: SuggestedPath[];
  updatedAt: string;
}

export interface ClosureArtifact {
  closureType: 'ASYNC_EXPERIMENT' | 'FACE_TO_FACE_BRIDGE';
  headline: string;
  agreedTakeaway: string;
  experimentDays?: number;
  partnerASignedAt?: string | null;
  partnerBSignedAt?: string | null;
  faceToFaceScript?: {
    settingTheTone: string;
    partnerAOpeningPrompt: string;
    partnerBListeningPrompt: string;
    partnerBOpeningPrompt: string;
    partnerAListeningPrompt: string;
    repairPhraseIfHeated: string;
  };
  checkInReflection?: string | null;
}

export interface ConflictThread {
  id: string;
  coupleId: string | null;
  createdBy: string;
  title: string;
  topicTags: string[];
  themeEmbedding: number[];
  isPerpetualIbctMode: boolean;
  perpetualDetectionReason?: string | null;
  status: ThreadStatus;
  closureArtifact: ClosureArtifact | null;
  followupDueAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PulsePayload {
  connectionScore: number; // 1..5
  externalStressLoad: number; // 1..5
  feltAppreciatedScore: number; // 1..5
  reflectionText: string;
  alignmentSummary?: string;
}

export interface AppreciationPayload {
  rawNote: string;
  polishedNote: string;
  specificMoment: string;
}

export interface CuriosityPayload {
  prompt: string;
  theme: string;
  partnerAResponse?: string;
  partnerBResponse?: string;
}

export interface PositiveRitual {
  id: string;
  coupleId: string | null;
  authorId: string;
  ritualType: RitualType;
  payload: PulsePayload | AppreciationPayload | CuriosityPayload;
  sharedWithPartner: boolean;
  createdAt: string;
}

export interface PrivateChatMessage {
  id: string;
  ownerId: string;
  channel: 'INTAKE' | 'COACH';
  role: 'user' | 'assistant';
  text: string;
  modality?: InputModality;
  pedagogicalPushback?: {
    triggeredTraitTitle: string;
    socraticQuestion: string;
    microSkillLesson: string;
  } | null;
  createdAt: string;
}

export interface MicroCheckIn {
  id: string;
  ownerId: string;
  question: string;
  options: string[];
  selectedAnswer: string | null;
  createdAt: string;
}

export interface AttuneDatabaseState {
  users: UserProfile[];
  coupleLinks: CoupleLink[];
  privateVaultItems: PrivateVaultItem[];
  sharedManualCards: SharedManualCard[];
  partnerProfileProposals: PartnerProfileProposal[];
  conflictThreads: ConflictThread[];
  rawPrivateVents: RawPrivateVent[];
  curatedSharedTurns: CuratedSharedTurn[];
  sharedMediatorInsights: SharedMediatorInsight[];
  positiveRituals: PositiveRitual[];
  privateChats: PrivateChatMessage[];
  microCheckIns: MicroCheckIn[];
}

export interface AuditLedgerSnapshot {
  viewerId: string;
  partnerId: string | null;
  partnerName: string | null;
  linkStatus: CoupleLinkStatus | 'SOLO';
  visibleToPartner: {
    manualCards: SharedManualCard[];
    sharedTurns: Array<CuratedSharedTurn & { threadTitle: string }>;
    positiveRituals: PositiveRitual[];
  };
  lockedPrivateOnly: {
    vaultItems: PrivateVaultItem[];
    rawVents: Array<RawPrivateVent & { threadTitle: string }>;
    draftManualCards: SharedManualCard[];
    unapprovedTurns: Array<CuratedSharedTurn & { threadTitle: string }>;
    privateChatsCount: number;
  };
}

export type ActivePerspective = 'PARTNER_A' | 'PARTNER_B' | 'CO_PRESENT';
export type WorkspaceTab = 'home' | 'mediation' | 'coach' | 'profiles' | 'audit';
