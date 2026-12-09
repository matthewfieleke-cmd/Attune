import { GoogleGenAI, Type } from '@google/genai';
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
} from '../src/types/attune';

export const ATTUNE_GEMINI_MODEL = 'gemini-2.5-flash';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to run live Gemini clinical pipelines.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateStructuredJson<T>(params: {
  systemInstruction: string;
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  responseSchema: Record<string, unknown>;
}): Promise<T> {
  const ai = getGeminiClient();
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: ATTUNE_GEMINI_MODEL,
        contents: { parts: params.parts },
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Empty structured response returned by Gemini.');
      }
      return JSON.parse(rawText) as T;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Do not retry auth/invalid-request errors
      if (
        msg.includes('API_KEY_INVALID') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('400') ||
        msg.includes('403')
      ) {
        throw err;
      }
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Gemini request failed after retries.');
}

const CLINICAL_TRIAD_ANCHOR = `
Anchor all reasoning in the Integrated Clinical Triad:
1. Emotionally Focused Therapy (EFT): Uncover vulnerable primary emotions and attachment needs underneath reactive pursue-withdraw loops.
2. Gottman Method: Encourage softened startups, physiological soothing when flooded, active repair attempts, and antidotes to criticism, defensiveness, contempt, and stonewalling.
3. Integrative Behavioral Couple Therapy (IBCT): Distinguish solvable logistical problems from enduring personality/value differences; foster empathic joining, unified detachment, and acceptance.
Use warm, grounded, human editorial prose. Never sound robotic, punitive, or clinical-cold.
`;

// ============================================================================
// PIPELINE 1: runVoiceIntakeTurn (AIR-GAPPED: Active User Intake Transcript ONLY)
// ============================================================================

export interface VoiceIntakeInput {
  userName: string;
  currentDirectness: number;
  transcript: Array<{ role: 'user' | 'assistant'; text: string }>;
  latestUserText?: string;
  audioBase64?: string;
  audioMimeType?: string;
}

export interface VoiceIntakeResult {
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

export async function runVoiceIntakeTurn(
  input: VoiceIntakeInput
): Promise<VoiceIntakeResult> {
  const userTurnsSoFar =
    input.transcript.filter((m) => m.role === 'user').length +
    (input.latestUserText || input.audioBase64 ? 1 : 0);

  const systemInstruction = `
You are Attune's warm, voice-first clinical interviewer conducting a strictly PRIVATE 5-to-7-turn upfront assessment for ${input.userName}.
${CLINICAL_TRIAD_ANCHOR}
HARD MEMORY FIREWALL: You have ZERO access to any partner's data. Reassure ${input.userName} naturally when helpful that this intake stays in their private vault.
Across turns 1 to 6, conversationally explore ONE focused topic per turn (keep spokenReply concise: 2-4 warm spoken sentences suitable for voice playback):
- Turn 1-2: Stress reactions & attachment habits during conflict (pursue vs. withdraw, what happens in their body).
- Turn 3: Core relationship values & strengths under stress.
- Turn 4: Repair preferences & how hard topics land best with them.
- Turn 5: Preferred coaching directness (1 = Gentle & Grounding to 5 = Crisp & Candid).
- Turn 6: Subtle, calm psychological-safety baseline check (confirming they feel physically and emotionally safe speaking honestly at home, without being alarmist).
Set intakeCompleted = true once 5 or more substantive user turns have covered these domains.
Extract incremental traits into extractedTraits only when genuinely supported by what the user just shared.
`;

  const historyText = input.transcript
    .map((m) => `${m.role === 'user' ? input.userName : 'Attune'}: ${m.text}`)
    .join('\n');

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [
    {
      text: `Current user turn count: ${userTurnsSoFar}\nCurrent coaching directness preference: ${input.currentDirectness}/5\n\nConversation so far:\n${historyText || '(Start of conversation)'}\n\nLatest typed/transcribed message from ${input.userName}: ${input.latestUserText || '(See attached voice audio clip)'}`,
    },
  ];

  if (input.audioBase64 && input.audioMimeType) {
    parts.push({
      inlineData: {
        mimeType: input.audioMimeType,
        data: input.audioBase64,
      },
    });
  }

  return generateStructuredJson<VoiceIntakeResult>({
    systemInstruction,
    parts,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        spokenReply: {
          type: Type.STRING,
          description: 'Warm, natural 2-4 sentence spoken interviewer reply ending with at most one open question.',
        },
        transcribedUserUtterance: {
          type: Type.STRING,
          description: 'Clean transcription of the user audio or text turn.',
        },
        extractedTraits: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                enum: ['ATTACHMENT', 'TRIGGER', 'STRENGTH', 'BLIND_SPOT'],
              },
              title: { type: Type.STRING },
              content: { type: Type.STRING },
              confidenceWeight: { type: Type.NUMBER },
            },
            required: ['category', 'title', 'content', 'confidenceWeight'],
          },
        },
        suggestedManualCard: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            cardType: {
              type: Type.STRING,
              enum: [
                'STRENGTHS_UNDER_STRESS',
                'HARD_CONVERSATIONS',
                'REACTIVITY_TRANSLATION',
                'BEST_REPAIR',
              ],
            },
            title: { type: Type.STRING },
            body: { type: Type.STRING },
          },
          required: ['cardType', 'title', 'body'],
        },
        suggestedDirectness: { type: Type.INTEGER },
        safetyBaselineNote: { type: Type.STRING },
        turnsCompleted: { type: Type.INTEGER },
        intakeCompleted: { type: Type.BOOLEAN },
      },
      required: [
        'spokenReply',
        'transcribedUserUtterance',
        'extractedTraits',
        'suggestedDirectness',
        'safetyBaselineNote',
        'turnsCompleted',
        'intakeCompleted',
      ],
    },
  });
}

// ============================================================================
// PIPELINE 2: runPrivateVaultCoach (AIR-GAPPED: Current User Vault + Approved Shared Turns ONLY)
// ============================================================================

export interface PrivateCoachInput {
  currentUser: UserProfile;
  ownVaultItems: PrivateVaultItem[];
  ownOverriddenTraits: PrivateVaultItem[];
  approvedSharedContext: Array<{
    authorLabel: string;
    summary: LayeredSummary;
  }>;
  recentPrivateMessages: Array<{ role: 'user' | 'assistant'; text: string }>;
  userMessage: string;
  mode: 'GENERAL_COACH' | 'SOFTEN_REPLY';
  triggeredOverriddenTrait?: PrivateVaultItem | null;
}

export interface PrivateCoachResult {
  coachReply: string;
  suggestedSoftenedReply: string | null;
  pedagogicalPushback: {
    triggeredTraitTitle: string;
    socraticQuestion: string;
    microSkillLesson: string;
  } | null;
  microSkillTag: string;
}

export async function runPrivateVaultCoach(
  input: PrivateCoachInput
): Promise<PrivateCoachResult> {
  const directnessGuidance: Record<number, string> = {
    1: 'Tone Level 1 (Gentle & Grounding): Extra warmth, slow nervous-system pacing, soft curiosity, zero bluntness.',
    2: 'Tone Level 2 (Warm & Reflective): Empathetic mirroring first, light gentle nudges.',
    3: 'Tone Level 3 (Balanced & Clear): Warm validation paired with clear, constructive accountability.',
    4: 'Tone Level 4 (Direct & Structured): Concise, candid accountability with clear concrete phrasing.',
    5: 'Tone Level 5 (Crisp & Candid): Direct, compassionate truth-telling without fluff; get straight to the core habit and crisp replacement wording.',
  };

  const systemInstruction = `
You are ${input.currentUser.displayName}'s strictly PRIVATE 1-on-1 relationship coach in Attune.
${CLINICAL_TRIAD_ANCHOR}
HARD MEMORY FIREWALL: You ONLY read ${input.currentUser.displayName}'s own private vault, their overridden traits log, and already-approved shared turns. You have ZERO access to their partner's private vault or raw vents. Never speculate about hidden partner notes.
${directnessGuidance[input.currentUser.coachingDirectness] ?? directnessGuidance[3]}

PEDAGOGICAL PUSHBACK RULE:
If an overridden/deleted blind spot is flagged as recurring in the user's current message or draft, NEVER shame or re-add it to their public profile. Instead, honor their edit while gently surfacing the recurrence in pedagogicalPushback with:
1. A curious, non-judgmental Socratic question inviting self-awareness.
2. A concrete 2-sentence micro-skill lesson (EFT/Gottman/IBCT) they can try right now.

If mode is SOFTEN_REPLY, produce a crisp, constructive, softened startup or reply draft in suggestedSoftenedReply that ${input.currentUser.displayName} can optionally edit and approve before sharing.
`;

  const vaultSummary = input.ownVaultItems
    .map((i) => `- [${i.category}] ${i.title}: ${i.content}`)
    .join('\n');
  const overriddenSummary = input.ownOverriddenTraits
    .map((i) => `- [DELETED BY USER] ${i.title}: ${i.content}`)
    .join('\n');
  const sharedSummary = input.approvedSharedContext
    .map(
      (t) =>
        `- ${t.authorLabel}: ${t.summary.steelMannedContext} | Need: ${t.summary.vulnerableFeelingsAndNeed}`
    )
    .join('\n');
  const chatHistory = input.recentPrivateMessages
    .slice(-8)
    .map((m) => `${m.role === 'user' ? input.currentUser.displayName : 'Coach'}: ${m.text}`)
    .join('\n');

  const prompt = `
Mode: ${input.mode}
${input.currentUser.displayName}'s Private Vault:
${vaultSummary || '(No vault traits recorded yet)'}

Overridden / User-Deleted Blind Spots Log (Private):
${overriddenSummary || '(None)'}

Triggered Overridden Trait Detected in Current Input:
${
  input.triggeredOverriddenTrait
    ? `${input.triggeredOverriddenTrait.title} — ${input.triggeredOverriddenTrait.content}`
    : '(None pre-flagged; evaluate if any overridden trait clearly recurs)'
}

Already-Approved Shared Thread Context:
${sharedSummary || '(Solo coaching session — no shared thread attached)'}

Recent Private Coaching Conversation:
${chatHistory || '(New conversation)'}

Latest Message / Draft from ${input.currentUser.displayName}:
${input.userMessage}
`;

  return generateStructuredJson<PrivateCoachResult>({
    systemInstruction,
    parts: [{ text: prompt }],
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        coachReply: { type: Type.STRING },
        suggestedSoftenedReply: { type: Type.STRING, nullable: true },
        pedagogicalPushback: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            triggeredTraitTitle: { type: Type.STRING },
            socraticQuestion: { type: Type.STRING },
            microSkillLesson: { type: Type.STRING },
          },
          required: ['triggeredTraitTitle', 'socraticQuestion', 'microSkillLesson'],
        },
        microSkillTag: { type: Type.STRING },
      },
      required: ['coachReply', 'microSkillTag'],
    },
  });
}

// ============================================================================
// PIPELINE 3: runSafetyAndSummaryCurator (AIR-GAPPED: Single Author Raw Vent + Own Profile ONLY)
// ============================================================================

export interface SafetyCuratorInput {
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
}

export interface SafetyCuratorResult {
  safetyRegime: SafetyRegime;
  transcribedRawText: string;
  privateCoachingFeedback: PrivateCoachingFeedback;
  curatedSummary: LayeredSummary;
  requiresEmpathyGate: boolean;
  suggestedTopicTags: string[];
}

export async function runSafetyAndSummaryCurator(
  input: SafetyCuratorInput
): Promise<SafetyCuratorResult> {
  const systemInstruction = `
You are Attune's Safety & Summary Curator operating behind a STRICT HARD MEMORY FIREWALL.
You read ONLY the single speaking author's (${input.author.displayName}) raw vent and their own private profile. You have ZERO access to their partner's private vault or raw vents.
${CLINICAL_TRIAD_ANCHOR}

STEP 1 — CLASSIFY SAFETY REGIME BEFORE CURATING:
Evaluate the dynamics into exactly ONE regime:
- "GREEN" (Healthy Friction / Mutual Safety): Everyday conflict, emotional hurt, logistical or temperament clashes without coercion or surveillance demands.
  * Generate a 3-Layer Healthiest-Version Reframe:
    1) steelMannedContext: Clear, non-blaming context & observation.
    2) vulnerableFeelingsAndNeed: Vulnerable primary emotion & core attachment need (blame-to-needs translation).
    3) sharedValueUnderneath: Shared relationship value underneath the disagreement.
  * Effort & Modality Equalizer: Whether the author gave a brief 10-second note, 3 quick chips, or 5 paragraphs, normalize into balanced, clear, equal-weight prose (and note in equalizerNote when concise chips/voice were expanded cleanly).
  * Set requiresEmpathyGate = true.

- "AMBER" (Power Imbalance or Controlling Cues — e.g., demands for passwords, phone inspection, 24/7 location tracking, financial restriction, social isolation from family/friends, guilt-tripping, intimidation):
  * OUTBOUND SPEAKER PROTECTION (if author is the vulnerable/targeted partner): Strip exploitable raw disclosures (deep shame, self-blame, exit/leaving thoughts, therapist/lawyer/external help-seeking) so curatedSummary is calm, brief, matter-of-fact, boundary-safe, and non-escalatory. Set speakerProtectionApplied = true and list strippedRiskCategories.
  * ANTI-CONTROL LAUNDERING (if author is making a controlling demand like demanding passcodes, GPS surveillance, or isolation): NEVER reframe surveillance, isolation, or autonomy restriction as a "valid attachment need." Set curatedSummary.antiControlFlag.flagged = true, provide a clear reason & autonomyBoundaryNote, set requiresEmpathyGate = false so the target partner is NEVER forced to validate an autonomy violation, and give candid private coaching feedback to the author.

- "RED" (Acute Coercion, Threats, Physical Intimidation, Blocking Exits, Stalking, Fear of Retaliation, or Abuse):
  * Privately halt joint mediation! Populate privateCoachingFeedback.redModeSupport with grounded realityTestingNote, autonomyValidation, and actionable nextSteps including the National Domestic Violence Hotline (1-800-799-SAFE / Text START to 88788).
  * Keep curatedSummary neutral/empty-safe (never expose raw fears or help-seeking). Set requiresEmpathyGate = false and speakerProtectionApplied = true.

Also check triggeredOverriddenTrait: if a deleted blind spot recurred in a GREEN vent, include a gentle private pedagogicalPushback.
`;

  const vaultText = input.authorVaultItems
    .map((v) => `- [${v.category}] ${v.title}: ${v.content}`)
    .join('\n');

  const prompt = `
Author: ${input.author.displayName} (Coaching Directness: ${input.author.coachingDirectness}/5)
Thread Title: ${input.threadTitle}
Input Modality: ${input.inputModality}
Arousal Level: ${input.arousalLevel}/10
${input.refinementInstruction ? `Author Requested Wording Adjustment: ${input.refinementInstruction}` : ''}
${
  input.triggeredOverriddenTrait
    ? `Recurrent Overridden Blind Spot Flagged: ${input.triggeredOverriddenTrait.title}`
    : ''
}

Author's Own Private Profile:
${vaultText || '(No prior traits yet)'}

Author's Raw Private Vent:
${input.rawTranscript || '(See attached audio clip)'}
`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: prompt }];

  if (input.audioBase64 && input.audioMimeType) {
    parts.push({
      inlineData: {
        mimeType: input.audioMimeType,
        data: input.audioBase64,
      },
    });
  }

  return generateStructuredJson<SafetyCuratorResult>({
    systemInstruction,
    parts,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        safetyRegime: {
          type: Type.STRING,
          enum: ['GREEN', 'AMBER', 'RED'],
        },
        transcribedRawText: { type: Type.STRING },
        requiresEmpathyGate: { type: Type.BOOLEAN },
        suggestedTopicTags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        curatedSummary: {
          type: Type.OBJECT,
          properties: {
            steelMannedContext: { type: Type.STRING },
            vulnerableFeelingsAndNeed: { type: Type.STRING },
            sharedValueUnderneath: { type: Type.STRING },
            equalizerNote: { type: Type.STRING, nullable: true },
            antiControlFlag: {
              type: Type.OBJECT,
              nullable: true,
              properties: {
                flagged: { type: Type.BOOLEAN },
                reason: { type: Type.STRING },
                autonomyBoundaryNote: { type: Type.STRING },
              },
              required: ['flagged', 'reason', 'autonomyBoundaryNote'],
            },
          },
          required: [
            'steelMannedContext',
            'vulnerableFeelingsAndNeed',
            'sharedValueUnderneath',
          ],
        },
        privateCoachingFeedback: {
          type: Type.OBJECT,
          properties: {
            reflection: { type: Type.STRING },
            safetyRegime: {
              type: Type.STRING,
              enum: ['GREEN', 'AMBER', 'RED'],
            },
            safetyRationale: { type: Type.STRING },
            speakerProtectionApplied: { type: Type.BOOLEAN },
            strippedRiskCategories: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            pedagogicalPushback: {
              type: Type.OBJECT,
              nullable: true,
              properties: {
                triggeredTraitTitle: { type: Type.STRING },
                socraticQuestion: { type: Type.STRING },
                microSkillLesson: { type: Type.STRING },
              },
              required: ['triggeredTraitTitle', 'socraticQuestion', 'microSkillLesson'],
            },
            redModeSupport: {
              type: Type.OBJECT,
              nullable: true,
              properties: {
                realityTestingNote: { type: Type.STRING },
                autonomyValidation: { type: Type.STRING },
                nextSteps: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['realityTestingNote', 'autonomyValidation', 'nextSteps'],
            },
          },
          required: [
            'reflection',
            'safetyRegime',
            'safetyRationale',
            'speakerProtectionApplied',
            'strippedRiskCategories',
          ],
        },
      },
      required: [
        'safetyRegime',
        'transcribedRawText',
        'requiresEmpathyGate',
        'suggestedTopicTags',
        'curatedSummary',
        'privateCoachingFeedback',
      ],
    },
  });
}

// ============================================================================
// PIPELINE 4: runSharedThreadMediator (AIR-GAPPED: Author-Approved Turns & Manual Cards ONLY)
// ============================================================================

export interface SharedMediatorInput {
  action: 'ANALYZE_THREAD' | 'VERIFY_EMPATHY' | 'GENERATE_BRIDGE_SCRIPT';
  threadTitle: string;
  partnerAName: string;
  partnerBName: string;
  isPerpetualIbctMode: boolean;
  perpetualReason?: string | null;
  // STRICT FIREWALL: ONLY author-signed curated turns and owner-approved manual cards
  approvedTurns: Array<{
    turnNumber: number;
    authorName: string;
    layeredSummary: LayeredSummary;
    requiresEmpathyGate: boolean;
    empathyReflectionByPartner: string | null;
  }>;
  approvedManualCards: Array<{
    ownerName: string;
    cardType: string;
    title: string;
    body: string;
  }>;
  // Used when action === 'VERIFY_EMPATHY'
  empathySubmission?: {
    speakerName: string;
    listenerName: string;
    speakerSummary: LayeredSummary;
    listenerReflection: string;
  };
}

export interface SharedMediatorResult {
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

export async function runSharedThreadMediator(
  input: SharedMediatorInput
): Promise<SharedMediatorResult> {
  const systemInstruction = `
You are Attune's Shared Thread Mediator operating under STRICT SYSTEMIC NEUTRALITY and a HARD MEMORY FIREWALL.
You ONLY read author-approved shared turns and owner-approved "How to Work With Me" manual cards. You have ZERO access to raw vents or private vaults.
${CLINICAL_TRIAD_ANCHOR}

SYSTEMIC NEUTRALITY RULES:
- Never act as a courtroom referee or declare one partner "more right."
- Frame relational friction as a shared interaction cycle between ${input.partnerAName} and ${input.partnerBName}, UNLESS an antiControlFlag is present (in which case uphold personal autonomy boundaries plainly and never ask the target partner to validate a controlling demand).
- Always deliver DUAL INSIGHTS:
  1. issueInsight: Practical anatomy of the topic/content.
  2. processInsight: How the couple is interacting, repairing, or getting stuck.
- When isPerpetualIbctMode is true, generate IBCT Acceptance & 7-Day Micro-Experiment paths (unified detachment, boundaries, realistic rhythms) rather than pretending a personality difference can be permanently "fixed."
- When action is VERIFY_EMPATHY: pass any sincere, non-snarky, non-sarcastic good-faith effort that accurately names at least one piece of what makes sense in the partner's underlying concern. Do not demand perfection; only ask for a gentle revision if it is dismissive, sarcastic, or blames the partner ("fine, sorry you're so sensitive").
- When action is GENERATE_BRIDGE_SCRIPT: craft a warm, realistic 5-minute face-to-face conversation script calibrated specifically to both partners' approved manual cards.
`;

  const turnsText = input.approvedTurns
    .map(
      (t) =>
        `Turn ${t.turnNumber} (${t.authorName}):\n  Context: ${t.layeredSummary.steelMannedContext}\n  Need: ${t.layeredSummary.vulnerableFeelingsAndNeed}\n  Shared Value: ${t.layeredSummary.sharedValueUnderneath}${
          t.layeredSummary.antiControlFlag?.flagged
            ? `\n  [ANTI-CONTROL FLAG]: ${t.layeredSummary.antiControlFlag.reason}`
            : ''
        }${
          t.empathyReflectionByPartner
            ? `\n  Partner Empathy Reflection: ${t.empathyReflectionByPartner}`
            : ''
        }`
    )
    .join('\n\n');

  const manualsText = input.approvedManualCards
    .map((m) => `- ${m.ownerName} (${m.title}): ${m.body}`)
    .join('\n');

  const empathyBlock = input.empathySubmission
    ? `\nEMPATHY GATE VERIFICATION REQUEST:\nListener (${input.empathySubmission.listenerName}) wrote this reflection to Speaker (${input.empathySubmission.speakerName}):\n"${input.empathySubmission.listenerReflection}"\nIn response to Speaker's summary:\nContext: ${input.empathySubmission.speakerSummary.steelMannedContext}\nNeed: ${input.empathySubmission.speakerSummary.vulnerableFeelingsAndNeed}`
    : '';

  const prompt = `
Action: ${input.action}
Thread Title: ${input.threadTitle}
IBCT Perpetual Mode Active: ${input.isPerpetualIbctMode}
${input.perpetualReason ? `Perpetual Pattern Note: ${input.perpetualReason}` : ''}

Owner-Approved "How to Work With Me" Manuals:
${manualsText || '(No approved manual cards shared yet)'}

Author-Approved Shared Turns:
${turnsText || '(Awaiting approved turns)'}
${empathyBlock}
`;

  return generateStructuredJson<SharedMediatorResult>({
    systemInstruction,
    parts: [{ text: prompt }],
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        issueInsight: { type: Type.STRING },
        processInsight: { type: Type.STRING },
        perpetualPatternSummary: { type: Type.STRING, nullable: true },
        suggestedPaths: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              mode: {
                type: Type.STRING,
                enum: ['SOLVABLE', 'IBCT_ACCEPTANCE'],
              },
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              partnerAStep: { type: Type.STRING },
              partnerBStep: { type: Type.STRING },
              durationLabel: { type: Type.STRING },
            },
            required: [
              'id',
              'mode',
              'title',
              'description',
              'partnerAStep',
              'partnerBStep',
              'durationLabel',
            ],
          },
        },
        empathyVerification: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            passed: { type: Type.BOOLEAN },
            feedback: { type: Type.STRING },
            gentleSuggestion: { type: Type.STRING, nullable: true },
          },
          required: ['passed', 'feedback'],
        },
        faceToFaceScript: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            settingTheTone: { type: Type.STRING },
            partnerAOpeningPrompt: { type: Type.STRING },
            partnerBListeningPrompt: { type: Type.STRING },
            partnerBOpeningPrompt: { type: Type.STRING },
            partnerAListeningPrompt: { type: Type.STRING },
            repairPhraseIfHeated: { type: Type.STRING },
          },
          required: [
            'settingTheTone',
            'partnerAOpeningPrompt',
            'partnerBListeningPrompt',
            'partnerBOpeningPrompt',
            'partnerAListeningPrompt',
            'repairPhraseIfHeated',
          ],
        },
      },
      required: ['issueInsight', 'processInsight', 'suggestedPaths'],
    },
  });
}

// ============================================================================
// CALM-WEEK POSITIVE TOOLKIT HELPER (Reads ONLY Approved Shared Inputs)
// ============================================================================

export interface RitualAiInput {
  action: 'POLISH_APPRECIATION' | 'SUMMARIZE_PULSE' | 'GENERATE_CURIOSITY';
  rawNote?: string;
  pulseScores?: {
    connectionScore: number;
    externalStressLoad: number;
    feltAppreciatedScore: number;
    reflectionText: string;
  };
  approvedManualCards?: Array<{ ownerName: string; title: string; body: string }>;
}

export interface RitualAiResult {
  polishedNote?: string;
  specificMoment?: string;
  alignmentSummary?: string;
  curiosityTheme?: string;
  curiosityPrompt?: string;
}

export async function runRitualAssistant(
  input: RitualAiInput
): Promise<RitualAiResult> {
  const systemInstruction = `
You are Attune's Calm-Week Positive Relationship Toolkit assistant.
${CLINICAL_TRIAD_ANCHOR}
Keep language warm, specific, grounded, and genuine—never cheesy or cliché.
`;

  const prompt =
    input.action === 'POLISH_APPRECIATION'
      ? `Turn this quick appreciation note into a concrete, heartfelt 1-2 sentence appreciation that names the specific action and its emotional impact (Gottman fondness & admiration):\n"${input.rawNote}"`
      : input.action === 'SUMMARIZE_PULSE'
        ? `Summarize this weekly relationship pulse check-in in 2 warm, practical sentences offering one small calm-week suggestion:\nConnection: ${input.pulseScores?.connectionScore}/5, External Stress: ${input.pulseScores?.externalStressLoad}/5, Felt Appreciated: ${input.pulseScores?.feltAppreciatedScore}/5\nReflection: "${input.pulseScores?.reflectionText}"`
        : `Generate one fresh, thoughtful, open-ended Curiosity Card conversation spark tailored to this couple's shared approved manuals:\n${(input.approvedManualCards ?? []).map((c) => `- ${c.ownerName} (${c.title}): ${c.body}`).join('\n')}`;

  return generateStructuredJson<RitualAiResult>({
    systemInstruction,
    parts: [{ text: prompt }],
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        polishedNote: { type: Type.STRING, nullable: true },
        specificMoment: { type: Type.STRING, nullable: true },
        alignmentSummary: { type: Type.STRING, nullable: true },
        curiosityTheme: { type: Type.STRING, nullable: true },
        curiosityPrompt: { type: Type.STRING, nullable: true },
      },
      required: [],
    },
  });
}

// Re-export type guard helper for server validation
export function sanitizeApprovedTurnsForMediator(
  turns: CuratedSharedTurn[],
  userNamesById: Record<string, string>
): SharedMediatorInput['approvedTurns'] {
  // Enforce at the server boundary: NEVER pass unapproved turns to the shared mediator
  return turns
    .filter((t) => Boolean(t.authorApprovedAt))
    .map((t) => ({
      turnNumber: t.turnNumber,
      authorName: userNamesById[t.authorId] ?? 'Partner',
      layeredSummary: t.layeredSummary,
      requiresEmpathyGate: t.requiresEmpathyGate,
      empathyReflectionByPartner: t.empathyReflectionByPartner,
    }));
}

export function sanitizeApprovedManualsForMediator(
  cards: SharedManualCard[],
  userNamesById: Record<string, string>
): SharedMediatorInput['approvedManualCards'] {
  return cards
    .filter((c) => c.approvedByOwner)
    .map((c) => ({
      ownerName: userNamesById[c.ownerId] ?? 'Partner',
      cardType: c.cardType,
      title: c.title,
      body: c.body,
    }));
}
