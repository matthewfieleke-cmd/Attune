import type {
  CuratedSharedTurn,
  InputModality,
  LayeredSummary,
  PrivateCoachingFeedback,
  PrivateVaultItem,
  SafetyRegime,
  SharedManualCard,
  SuggestedPath,
  UserProfile,
} from '../types/attune';

export interface ServerConfig {
  model: string;
  storageAdapter: 'NeonPostgresRepository' | 'IsolatedLocalVaultRepository';
  neonConfigured: boolean;
  geminiConfigured: boolean;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${response.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchServerConfig(): Promise<ServerConfig> {
  const res = await fetch('/api/config');
  if (!res.ok) {
    return {
      model: 'gemini-2.5-flash',
      storageAdapter: 'IsolatedLocalVaultRepository',
      neonConfigured: false,
      geminiConfigured: false,
    };
  }
  return (await res.json()) as ServerConfig;
}

export interface IntakeResponse {
  spokenReply: string;
  transcribedUserUtterance: string;
  extractedTraits: Array<{
    category: 'ATTACHMENT' | 'TRIGGER' | 'STRENGTH' | 'BLIND_SPOT';
    title: string;
    content: string;
    confidenceWeight: number;
  }>;
  suggestedManualCard: {
    cardType:
      | 'STRENGTHS_UNDER_STRESS'
      | 'HARD_CONVERSATIONS'
      | 'REACTIVITY_TRANSLATION'
      | 'BEST_REPAIR';
    title: string;
    body: string;
  } | null;
  suggestedDirectness: number;
  safetyBaselineNote: string;
  turnsCompleted: number;
  intakeCompleted: boolean;
}

export function callVoiceIntakePipeline(payload: {
  userName: string;
  currentDirectness: number;
  transcript: Array<{ role: 'user' | 'assistant'; text: string }>;
  latestUserText?: string;
  audioBase64?: string;
  audioMimeType?: string;
}): Promise<IntakeResponse> {
  return postJson<IntakeResponse>('/api/ai/intake', payload);
}

export interface PrivateCoachResponse {
  coachReply: string;
  suggestedSoftenedReply: string | null;
  pedagogicalPushback: {
    triggeredTraitTitle: string;
    socraticQuestion: string;
    microSkillLesson: string;
  } | null;
  microSkillTag: string;
}

export function callPrivateCoachPipeline(payload: {
  currentUser: UserProfile;
  ownVaultItems: PrivateVaultItem[];
  ownOverriddenTraits: PrivateVaultItem[];
  approvedSharedContext: Array<{ authorLabel: string; summary: LayeredSummary }>;
  recentPrivateMessages: Array<{ role: 'user' | 'assistant'; text: string }>;
  userMessage: string;
  mode: 'GENERAL_COACH' | 'SOFTEN_REPLY';
  triggeredOverriddenTrait?: PrivateVaultItem | null;
}): Promise<PrivateCoachResponse> {
  return postJson<PrivateCoachResponse>('/api/ai/private-coach', payload);
}

export interface CuratorResponse {
  safetyRegime: SafetyRegime;
  transcribedRawText: string;
  requiresEmpathyGate: boolean;
  suggestedTopicTags: string[];
  curatedSummary: LayeredSummary;
  privateCoachingFeedback: PrivateCoachingFeedback;
}

export function callSafetyCuratorPipeline(payload: {
  author: UserProfile;
  authorVaultItems: PrivateVaultItem[];
  authorOverriddenTraits: PrivateVaultItem[];
  threadTitle: string;
  inputModality: InputModality;
  arousalLevel: number;
  rawTranscript: string;
  audioBase64?: string;
  audioMimeType?: string;
  refinementInstruction?: string;
  triggeredOverriddenTrait?: PrivateVaultItem | null;
}): Promise<CuratorResponse> {
  return postJson<CuratorResponse>('/api/ai/curate', payload);
}

export interface MediatorResponse {
  issueInsight: string;
  processInsight: string;
  perpetualPatternSummary: string | null;
  suggestedPaths: SuggestedPath[];
  empathyVerification?: {
    passed: boolean;
    feedback: string;
    gentleSuggestion: string | null;
  } | null;
  faceToFaceScript?: {
    settingTheTone: string;
    partnerAOpeningPrompt: string;
    partnerBListeningPrompt: string;
    partnerBOpeningPrompt: string;
    partnerAListeningPrompt: string;
    repairPhraseIfHeated: string;
  } | null;
}

export function callSharedMediatorPipeline(payload: {
  action: 'ANALYZE_THREAD' | 'VERIFY_EMPATHY' | 'GENERATE_BRIDGE_SCRIPT';
  threadTitle: string;
  partnerAName: string;
  partnerBName: string;
  isPerpetualIbctMode: boolean;
  perpetualReason?: string | null;
  turns: CuratedSharedTurn[];
  manualCards: SharedManualCard[];
  userNamesById: Record<string, string>;
  empathySubmission?: {
    speakerName: string;
    listenerName: string;
    speakerSummary: LayeredSummary;
    listenerReflection: string;
  };
}): Promise<MediatorResponse> {
  return postJson<MediatorResponse>('/api/ai/mediate', payload);
}

export interface RitualResponse {
  polishedNote?: string;
  specificMoment?: string;
  alignmentSummary?: string;
  curiosityTheme?: string;
  curiosityPrompt?: string;
}

export function callRitualAssistant(payload: {
  action: 'POLISH_APPRECIATION' | 'SUMMARIZE_PULSE' | 'GENERATE_CURIOSITY';
  rawNote?: string;
  pulseScores?: {
    connectionScore: number;
    externalStressLoad: number;
    feltAppreciatedScore: number;
    reflectionText: string;
  };
  approvedManualCards?: Array<{ ownerName: string; title: string; body: string }>;
}): Promise<RitualResponse> {
  return postJson<RitualResponse>('/api/ai/ritual', payload);
}
