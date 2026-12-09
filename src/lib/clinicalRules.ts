import type {
  ConflictThread,
  PrivateVaultItem,
  SafetyRegime,
} from '../types/attune';

export const RECENCY_HALF_LIFE_DAYS = 45;
export const GROWTH_GRADUATION_THRESHOLD = 0.45;
export const PERPETUAL_SIMILARITY_THRESHOLD = 0.72;

/**
 * Exponential recency decay for growth edges and blind spots so older habits
 * naturally fade as healthier sessions accumulate.
 */
export function computeDecayedConfidence(
  baseWeight: number,
  lastReinforcedAt: string,
  now: Date = new Date(),
  halfLifeDays: number = RECENCY_HALF_LIFE_DAYS
): number {
  const clampedBase = Math.max(0, Math.min(1, baseWeight));
  const reinforcedMs = Date.parse(lastReinforcedAt);
  if (Number.isNaN(reinforcedMs)) {
    return Number(clampedBase.toFixed(3));
  }
  const elapsedDays = Math.max(0, (now.getTime() - reinforcedMs) / (1000 * 60 * 60 * 24));
  const decayFactor = Math.exp((-Math.LN2 * elapsedDays) / halfLifeDays);
  return Number((clampedBase * decayFactor).toFixed(3));
}

export function daysSince(isoTimestamp: string, now: Date = new Date()): number {
  const ms = Date.parse(isoTimestamp);
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, Math.floor((now.getTime() - ms) / (1000 * 60 * 60 * 24)));
}

/**
 * Determines whether a blind spot or trigger has decayed enough to offer
 * a "Celebrate Growth Check-In" graduation prompt.
 */
export function isReadyForGrowthGraduation(
  item: PrivateVaultItem,
  now: Date = new Date()
): boolean {
  if (item.deletedByUser || item.graduatedAt) return false;
  if (item.category !== 'BLIND_SPOT' && item.category !== 'TRIGGER') return false;
  const decayed = computeDecayedConfidence(item.confidenceWeight, item.lastReinforcedAt, now);
  return decayed <= GROWTH_GRADUATION_THRESHOLD || daysSince(item.lastReinforcedAt, now) >= 35;
}

/**
 * Produces a deterministic 768-dimensional unit vector from topic tags and title
 * for pgvector storage and cosine similarity matching.
 */
export function computeDeterministicThemeEmbedding(
  tags: string[],
  title: string
): number[] {
  const dims = 768;
  const vector = new Array<number>(dims).fill(0);
  const tokens = [
    ...tags.flatMap((t) => t.toLowerCase().split(/[^a-z0-9]+/)),
    ...title.toLowerCase().split(/[^a-z0-9]+/),
  ].filter((tok) => tok.length >= 3);

  for (const token of tokens) {
    let hash1 = 2166136261;
    let hash2 = 5381;
    for (let i = 0; i < token.length; i++) {
      const code = token.charCodeAt(i);
      hash1 = Math.imul(hash1 ^ code, 16777619);
      hash2 = (Math.imul(hash2, 33) ^ code) >>> 0;
    }
    const idx1 = Math.abs(hash1) % dims;
    const idx2 = Math.abs(hash2) % dims;
    const idx3 = Math.abs(hash1 + hash2) % dims;
    vector[idx1] += 1.0;
    vector[idx2] += 0.65;
    vector[idx3] += 0.35;
  }

  const magnitude = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
  if (magnitude === 0) return vector;
  return vector.map((v) => Number((v / magnitude).toFixed(5)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

const ENDURING_VALUE_CLASH_KEYWORDS = [
  'alone-time',
  'introvert',
  'extrovert',
  'social-battery',
  'extended-family',
  'in-laws',
  'spending-vs-saving',
  'tidiness',
  'parenting-style',
  'religion',
  'intimacy-pace',
  'spontaneity',
  'planning',
];

export interface PerpetualDetectionResult {
  isPerpetual: boolean;
  matchingThreadIds: string[];
  matchedThemes: string[];
  reason: string | null;
}

/**
 * IBCT Perpetual vs. Solvable auto-detection:
 * Flags an ongoing dynamic when a theme recurs across 2+ prior threads (by tag overlap
 * or vector similarity) OR clearly represents an enduring personality/value polarity.
 */
export function detectPerpetualDynamic(
  currentThreadId: string | null,
  currentTags: string[],
  currentEmbedding: number[],
  historicalThreads: ConflictThread[]
): PerpetualDetectionResult {
  const normalizedCurrentTags = new Set(
    currentTags.map((t) => t.trim().toLowerCase()).filter(Boolean)
  );

  const matchingThreadIds: string[] = [];
  const matchedThemesSet = new Set<string>();

  for (const thread of historicalThreads) {
    if (currentThreadId && thread.id === currentThreadId) continue;

    const sharedTags = thread.topicTags
      .map((t) => t.trim().toLowerCase())
      .filter((t) => normalizedCurrentTags.has(t));

    const similarity =
      currentEmbedding.length > 0 && thread.themeEmbedding.length === currentEmbedding.length
        ? cosineSimilarity(currentEmbedding, thread.themeEmbedding)
        : 0;

    if (sharedTags.length > 0 || similarity >= PERPETUAL_SIMILARITY_THRESHOLD) {
      matchingThreadIds.push(thread.id);
      sharedTags.forEach((t) => matchedThemesSet.add(t));
    }
  }

  const enduringTags = Array.from(normalizedCurrentTags).filter((t) =>
    ENDURING_VALUE_CLASH_KEYWORDS.some((kw) => t.includes(kw))
  );

  if (matchingThreadIds.length >= 2) {
    const themesList = Array.from(matchedThemesSet);
    return {
      isPerpetual: true,
      matchingThreadIds,
      matchedThemes: themesList,
      reason: `This theme (${themesList.join(', ') || 'shared core pattern'}) has surfaced across ${matchingThreadIds.length} previous conversations. Shifting to IBCT Ongoing Dynamic & Acceptance Mode so you can build unified detachment and a 7-day micro-experiment instead of forcing a one-time fix.`,
    };
  }

  if (matchingThreadIds.length >= 1 && enduringTags.length >= 2) {
    return {
      isPerpetual: true,
      matchingThreadIds,
      matchedThemes: enduringTags,
      reason: `Recurring personality and value polarity detected (${enduringTags.join(', ')}). Switching to IBCT Ongoing Dynamic & Acceptance Mode to support empathic joining and workable boundaries.`,
    };
  }

  return {
    isPerpetual: false,
    matchingThreadIds,
    matchedThemes: Array.from(matchedThemesSet),
    reason: null,
  };
}

/**
 * Checks whether raw text echoes a blind spot the user manually deleted/overrode
 * so the private coach can gently offer Pedagogical Pushback.
 */
export function findTriggeredOverriddenTraits(
  rawText: string,
  overriddenTraits: PrivateVaultItem[]
): PrivateVaultItem[] {
  const lower = rawText.toLowerCase();
  if (!lower.trim()) return [];

  const behavioralHeuristics: Record<string, string[]> = {
    interrogat: ['why did you', 'answer me', 'explain yourself', 'stop ignoring', 'tell me right now'],
    rapid: ['texted five times', 'called three times', 'keep asking', 'follow-up', 'answer me', 'why won\'t you'],
    withdraw: ['shut down', 'walked out', 'silent treatment', 'whatever', 'done talking', 'leave me alone'],
    defensive: ['not my fault', 'you always', 'you never', 'i only did that because you'],
    scorekeep: ['last time you', 'remember when you', 'i always do', 'you owe me'],
  };

  return overriddenTraits.filter((trait) => {
    if (trait.category !== 'OVERRIDDEN_TRAIT' && !trait.deletedByUser) return false;
    const explicitKeywords = (trait.keywords ?? []).map((k) => k.toLowerCase());
    if (explicitKeywords.some((kw) => kw.length >= 3 && lower.includes(kw))) {
      return true;
    }
    const titleLower = `${trait.title} ${trait.content}`.toLowerCase();
    for (const [stem, triggers] of Object.entries(behavioralHeuristics)) {
      if (titleLower.includes(stem) && triggers.some((phrase) => lower.includes(phrase))) {
        return true;
      }
    }
    return false;
  });
}

export interface RetaliationRiskCheck {
  hasRisk: boolean;
  warnings: string[];
}

/**
 * Speaker Protection guard for AMBER (power-imbalance) curation:
 * Warns the author privately before sign-off if they manually re-inserted
 * high-risk disclosures that could be exploited or trigger retaliation.
 */
export function detectSensitiveDisclosureReinsertion(
  draftSummaryText: string,
  regime: SafetyRegime
): RetaliationRiskCheck {
  if (regime === 'GREEN') {
    return { hasRisk: false, warnings: [] };
  }

  const lower = draftSummaryText.toLowerCase();
  const warnings: string[] = [];

  const patterns: Array<{ regex: RegExp; warning: string }> = [
    {
      regex: /\b(leaving you|divorce|pack my bags|move out|secretly saving|escape plan|exit plan)\b/i,
      warning:
        'Mentions exit or separation thoughts. Under unequal power dynamics, disclosing exit planning prematurely can increase retaliation or escalation risk.',
    },
    {
      regex: /\b(therapist said|lawyer|hotline|told my sister|told my friends|called support|domestic)\b/i,
      warning:
        'References outside confidants or professional support. Keeping external support private protects your safety network from interference.',
    },
    {
      regex: /\b(my password|passcode|bank pin|location tracking|share my location|check my phone)\b/i,
      warning:
        'Includes access credentials or surveillance concessions. Keep your message focused on calm, non-negotiable personal boundaries.',
    },
    {
      regex: /\b(i am worthless|everything is my fault|i deserve|i am crazy|i ruined everything)\b/i,
      warning:
        'Contains deep self-blame or shame phrasing that can be weaponized in unbalanced arguments. Consider keeping the language factual and grounded.',
    },
  ];

  for (const item of patterns) {
    if (item.regex.test(lower)) {
      warnings.push(item.warning);
    }
  }

  return {
    hasRisk: warnings.length > 0,
    warnings,
  };
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function getDirectnessLabel(level: number): string {
  switch (level) {
    case 1:
      return '1 · Gentle & Grounding';
    case 2:
      return '2 · Warm & Reflective';
    case 3:
      return '3 · Balanced & Clear';
    case 4:
      return '4 · Direct & Structured';
    case 5:
      return '5 · Crisp & Candid';
    default:
      return '3 · Balanced & Clear';
  }
}
