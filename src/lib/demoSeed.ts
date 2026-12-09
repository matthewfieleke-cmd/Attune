import { computeDeterministicThemeEmbedding } from './clinicalRules';
import type { AttuneDatabaseState } from '../types/attune';

export const DEMO_PARTNER_A_ID = 'user_maya';
export const DEMO_PARTNER_B_ID = 'user_jordan';
export const DEMO_COUPLE_ID = 'couple_maya_jordan';

function daysAgoIso(days: number): string {
  const date = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return date.toISOString();
}

function hoursFromNowIso(hours: number): string {
  const date = new Date(Date.now() + hours * 60 * 60 * 1000);
  return date.toISOString();
}

export function createDemoCoupleState(): AttuneDatabaseState {
  const priorThread1Tags = ['alone-time', 'extended-family', 'social-battery'];
  const priorThread2Tags = ['alone-time', 'extended-family', 'social-battery'];
  const activePerpetualTags = ['alone-time', 'extended-family', 'social-battery'];
  const amberTags = ['privacy', 'autonomy', 'phone-boundaries'];
  const redTags = ['safety-pause', 'individual-reflection'];

  return {
    users: [
      {
        id: DEMO_PARTNER_A_ID,
        displayName: 'Maya',
        coachingDirectness: 3,
        intakeCompleted: true,
        createdAt: daysAgoIso(62),
      },
      {
        id: DEMO_PARTNER_B_ID,
        displayName: 'Jordan',
        coachingDirectness: 4,
        intakeCompleted: true,
        createdAt: daysAgoIso(60),
      },
    ],
    coupleLinks: [
      {
        id: DEMO_COUPLE_ID,
        partnerAId: DEMO_PARTNER_A_ID,
        partnerBId: DEMO_PARTNER_B_ID,
        inviteCode: 'ATN482',
        status: 'ACTIVE',
        createdAt: daysAgoIso(60),
        unlinkedAt: null,
      },
    ],
    privateVaultItems: [
      // Maya's Private Coaching Vault (STRICTLY CONFIDENTIAL)
      {
        id: 'vault_maya_1',
        ownerId: DEMO_PARTNER_A_ID,
        category: 'ATTACHMENT',
        title: 'Anxious pursuit under silence',
        content:
          'When a tense moment pauses without a clear time to reconnect, Maya feels a surge of abandonment anxiety and pushes for immediate resolution.',
        confidenceWeight: 0.88,
        lastReinforcedAt: daysAgoIso(4),
        deletedByUser: false,
      },
      {
        id: 'vault_maya_2',
        ownerId: DEMO_PARTNER_A_ID,
        category: 'TRIGGER',
        title: 'Unannounced changes to weekend plans',
        content:
          'Last-minute shifts to family commitments trigger feeling sidelined rather than consulted as a teammate.',
        confidenceWeight: 0.82,
        lastReinforcedAt: daysAgoIso(9),
        deletedByUser: false,
      },
      {
        id: 'vault_maya_3',
        ownerId: DEMO_PARTNER_A_ID,
        category: 'STRENGTH',
        title: 'Quick to name warmth after repair',
        content:
          'Once Maya feels heard, she genuinely lets resentment go and restores humor and affection readily.',
        confidenceWeight: 0.91,
        lastReinforcedAt: daysAgoIso(2),
        deletedByUser: false,
      },
      {
        id: 'vault_maya_4',
        ownerId: DEMO_PARTNER_A_ID,
        category: 'BLIND_SPOT',
        title: 'Bringing up past missed promises during unrelated logistics',
        content:
          'Kitchen-sinking older disappointments during small scheduling disagreements (has not recurred in 54 days — ready for graduation check-in).',
        confidenceWeight: 0.72,
        lastReinforcedAt: daysAgoIso(54),
        deletedByUser: false,
        graduatedAt: null,
      },
      {
        id: 'vault_maya_overridden_1',
        ownerId: DEMO_PARTNER_A_ID,
        category: 'OVERRIDDEN_TRAIT',
        title: 'Rapid-fire follow-up questioning when anxious',
        content:
          'User removed this blind spot from active profile: sending rapid-fire follow-up texts or repeating "why won\'t you answer me" when Jordan goes quiet.',
        confidenceWeight: 0.78,
        lastReinforcedAt: daysAgoIso(12),
        deletedByUser: true,
        keywords: [
          'why won\'t you answer',
          'texted five times',
          'answer me',
          'keep asking',
          'ignoring me',
          'explain yourself',
        ],
      },
      // Jordan's Private Coaching Vault (STRICTLY CONFIDENTIAL)
      {
        id: 'vault_jordan_1',
        ownerId: DEMO_PARTNER_B_ID,
        category: 'ATTACHMENT',
        title: 'Protective withdrawal under criticism',
        content:
          'When conflict feels fast or sharp, Jordan\'s nervous system spikes and he pulls back to avoid saying something regretful, which unintentionally reads as coldness.',
        confidenceWeight: 0.86,
        lastReinforcedAt: daysAgoIso(5),
        deletedByUser: false,
      },
      {
        id: 'vault_jordan_2',
        ownerId: DEMO_PARTNER_B_ID,
        category: 'TRIGGER',
        title: 'Feeling graded or scrutinized on effort',
        content:
          'Framing differences as lack of care makes Jordan feel like he can never get it right, accelerating shutdown.',
        confidenceWeight: 0.8,
        lastReinforcedAt: daysAgoIso(11),
        deletedByUser: false,
      },
      {
        id: 'vault_jordan_3',
        ownerId: DEMO_PARTNER_B_ID,
        category: 'BLIND_SPOT',
        title: 'Walking away without giving a return time',
        content:
          'Taking space to cool off without saying "I need 30 minutes and I will come back at 7:30" leaves Maya guessing.',
        confidenceWeight: 0.76,
        lastReinforcedAt: daysAgoIso(48),
        deletedByUser: false,
        graduatedAt: null,
      },
      {
        id: 'vault_jordan_4',
        ownerId: DEMO_PARTNER_B_ID,
        category: 'STRENGTH',
        title: 'Steady, thoughtful follow-through once grounded',
        content:
          'After 20 minutes of quiet processing, Jordan articulates nuanced empathy and keeps commitments reliably.',
        confidenceWeight: 0.9,
        lastReinforcedAt: daysAgoIso(3),
        deletedByUser: false,
      },
    ],
    sharedManualCards: [
      // Maya's Approved Tier 2 Shared Manual
      {
        id: 'manual_maya_1',
        ownerId: DEMO_PARTNER_A_ID,
        coupleId: DEMO_COUPLE_ID,
        cardType: 'STRENGTHS_UNDER_STRESS',
        title: 'My Strengths Under Stress',
        body: 'I care deeply about keeping us connected and I am always willing to come back to the table and repair once we slow down.',
        approvedByOwner: true,
        updatedAt: daysAgoIso(14),
      },
      {
        id: 'manual_maya_2',
        ownerId: DEMO_PARTNER_A_ID,
        coupleId: DEMO_COUPLE_ID,
        cardType: 'HARD_CONVERSATIONS',
        title: 'How to Bring Up Hard Things With Me',
        body: 'Start by reassuring me we are on the same team, then name the concrete issue directly. Knowing when we will finish the talk helps me stay calm.',
        approvedByOwner: true,
        updatedAt: daysAgoIso(14),
      },
      {
        id: 'manual_maya_3',
        ownerId: DEMO_PARTNER_A_ID,
        coupleId: DEMO_COUPLE_ID,
        cardType: 'REACTIVITY_TRANSLATION',
        title: 'What My Reactivity Actually Means',
        body: 'When I talk faster or push to solve it right now, I am not trying to corner you—I am scared distance between us will stay unresolved.',
        approvedByOwner: true,
        updatedAt: daysAgoIso(14),
      },
      {
        id: 'manual_maya_4',
        ownerId: DEMO_PARTNER_A_ID,
        coupleId: DEMO_COUPLE_ID,
        cardType: 'BEST_REPAIR',
        title: 'Best Ways to Repair With Me',
        body: 'A brief hug or naming one thing you understood about my perspective resets me faster than a long logical debate.',
        approvedByOwner: true,
        updatedAt: daysAgoIso(10),
      },
      {
        id: 'manual_maya_draft',
        ownerId: DEMO_PARTNER_A_ID,
        coupleId: DEMO_COUPLE_ID,
        cardType: 'HARD_CONVERSATIONS',
        title: 'Draft Note on Holiday Boundaries (Not Yet Shared)',
        body: 'Working on how to articulate needing one quiet morning alone during family visits without sounding ungrateful.',
        approvedByOwner: false,
        updatedAt: daysAgoIso(1),
      },
      // Jordan's Approved Tier 2 Shared Manual
      {
        id: 'manual_jordan_1',
        ownerId: DEMO_PARTNER_B_ID,
        coupleId: DEMO_COUPLE_ID,
        cardType: 'STRENGTHS_UNDER_STRESS',
        title: 'My Strengths Under Stress',
        body: 'I try hard not to say words that leave scars. Once my pulse settles, I think carefully and want solutions that respect both of us.',
        approvedByOwner: true,
        updatedAt: daysAgoIso(15),
      },
      {
        id: 'manual_jordan_2',
        ownerId: DEMO_PARTNER_B_ID,
        coupleId: DEMO_COUPLE_ID,
        cardType: 'HARD_CONVERSATIONS',
        title: 'How to Bring Up Hard Things With Me',
        body: 'Give me a 10-minute heads-up and focus on one topic at a time. Asking "Can we troubleshoot Sunday?" lands much easier than listing past misses.',
        approvedByOwner: true,
        updatedAt: daysAgoIso(15),
      },
      {
        id: 'manual_jordan_3',
        ownerId: DEMO_PARTNER_B_ID,
        coupleId: DEMO_COUPLE_ID,
        cardType: 'REACTIVITY_TRANSLATION',
        title: 'What My Withdrawal Actually Means',
        body: 'When I go quiet, I am not shutting you out or punishing you—my mind is flooded and I am trying to keep from snapping.',
        approvedByOwner: true,
        updatedAt: daysAgoIso(15),
      },
      {
        id: 'manual_jordan_4',
        ownerId: DEMO_PARTNER_B_ID,
        coupleId: DEMO_COUPLE_ID,
        cardType: 'BEST_REPAIR',
        title: 'Best Ways to Repair With Me',
        body: 'A clear 20-minute breather with a promised return time, followed by a walk together without phones.',
        approvedByOwner: true,
        updatedAt: daysAgoIso(12),
      },
    ],
    partnerProfileProposals: [
      {
        id: 'proposal_1',
        coupleId: DEMO_COUPLE_ID,
        proposerId: DEMO_PARTNER_B_ID,
        recipientId: DEMO_PARTNER_A_ID,
        proposedObservation:
          'When Sunday evening gets hectic, a 20-minute tea break before we map out the week seems to help both of us feel much more grounded.',
        status: 'PENDING',
        createdAt: daysAgoIso(1),
      },
      {
        id: 'proposal_2',
        coupleId: DEMO_COUPLE_ID,
        proposerId: DEMO_PARTNER_A_ID,
        recipientId: DEMO_PARTNER_B_ID,
        proposedObservation:
          'You always seem noticeably more relaxed during hard talks when we sit side-by-side on the porch rather than across the kitchen table.',
        status: 'PENDING',
        createdAt: daysAgoIso(2),
      },
    ],
    conflictThreads: [
      // Historical Thread 1 (feeds Perpetual IBCT Auto-Detection)
      {
        id: 'thread_hist_1',
        coupleId: DEMO_COUPLE_ID,
        createdBy: DEMO_PARTNER_A_ID,
        title: 'Holiday Travel & Recharge Time',
        topicTags: priorThread1Tags,
        themeEmbedding: computeDeterministicThemeEmbedding(
          priorThread1Tags,
          'Holiday Travel & Recharge Time'
        ),
        isPerpetualIbctMode: false,
        perpetualDetectionReason: null,
        status: 'RESOLVED_ASYNC',
        closureArtifact: {
          closureType: 'ASYNC_EXPERIMENT',
          headline: 'Built-in 90-minute recharge window on travel days',
          agreedTakeaway:
            'Jordan gets an unapologetic 90-minute solo walk on family visit days; Maya gets joyful presence at dinner.',
          experimentDays: 7,
          partnerASignedAt: daysAgoIso(38),
          partnerBSignedAt: daysAgoIso(38),
        },
        followupDueAt: null,
        createdAt: daysAgoIso(40),
        updatedAt: daysAgoIso(38),
      },
      // Historical Thread 2 (feeds Perpetual IBCT Auto-Detection)
      {
        id: 'thread_hist_2',
        coupleId: DEMO_COUPLE_ID,
        createdBy: DEMO_PARTNER_B_ID,
        title: 'Weekend Hosting & Quiet Mornings',
        topicTags: priorThread2Tags,
        themeEmbedding: computeDeterministicThemeEmbedding(
          priorThread2Tags,
          'Weekend Hosting & Quiet Mornings'
        ),
        isPerpetualIbctMode: false,
        perpetualDetectionReason: null,
        status: 'BRIDGED_OFFLINE',
        closureArtifact: {
          closureType: 'FACE_TO_FACE_BRIDGE',
          headline: 'Saturday morning quiet coffee ritual before guests arrive',
          agreedTakeaway:
            'We protect Saturday until 11am as unscheduled quiet time before hosting friends or family.',
        },
        followupDueAt: null,
        createdAt: daysAgoIso(22),
        updatedAt: daysAgoIso(20),
      },
      // ACTIVE THREAD 1: GREEN -> Empathy Gate passed -> Ongoing Dialogue -> Perpetual IBCT Auto-Detected
      {
        id: 'thread_active_ibct',
        coupleId: DEMO_COUPLE_ID,
        createdBy: DEMO_PARTNER_A_ID,
        title: 'Sunday Family Dinners & Quiet Recharge',
        topicTags: activePerpetualTags,
        themeEmbedding: computeDeterministicThemeEmbedding(
          activePerpetualTags,
          'Sunday Family Dinners & Quiet Recharge'
        ),
        isPerpetualIbctMode: true,
        perpetualDetectionReason:
          'This theme (alone-time, extended-family, social-battery) has surfaced across 2 previous conversations. Shifted automatically to IBCT Ongoing Dynamic & Acceptance Mode so you can build unified detachment and a 7-day micro-experiment rather than forcing a permanent personality change.',
        status: 'DIALOGUE',
        closureArtifact: null,
        followupDueAt: hoursFromNowIso(48),
        createdAt: daysAgoIso(2),
        updatedAt: daysAgoIso(0),
      },
      // ACTIVE THREAD 2: AMBER Power-Imbalance Curation Demo (Speaker Protection + Anti-Control Laundering)
      {
        id: 'thread_amber_demo',
        coupleId: DEMO_COUPLE_ID,
        createdBy: DEMO_PARTNER_B_ID,
        title: 'Location Sharing & Phone Check-Ins',
        topicTags: amberTags,
        themeEmbedding: computeDeterministicThemeEmbedding(
          amberTags,
          'Location Sharing & Phone Check-Ins'
        ),
        isPerpetualIbctMode: false,
        perpetualDetectionReason: null,
        status: 'EMPATHY_GATE',
        closureArtifact: null,
        followupDueAt: null,
        createdAt: daysAgoIso(1),
        updatedAt: daysAgoIso(0),
      },
      // ACTIVE THREAD 3: RED Acute Safety Pause Demo (Neutral Shared Status + Private Confidential Support)
      {
        id: 'thread_red_demo',
        coupleId: DEMO_COUPLE_ID,
        createdBy: DEMO_PARTNER_A_ID,
        title: 'Paused for individual reflection',
        topicTags: redTags,
        themeEmbedding: computeDeterministicThemeEmbedding(
          redTags,
          'Paused for individual reflection'
        ),
        isPerpetualIbctMode: false,
        perpetualDetectionReason: null,
        status: 'PAUSED_INDIVIDUAL',
        closureArtifact: null,
        followupDueAt: null,
        createdAt: daysAgoIso(1),
        updatedAt: daysAgoIso(1),
      },
    ],
    rawPrivateVents: [
      // Maya's Raw Vent for Thread 1 (GREEN — NEVER visible to Jordan)
      {
        id: 'vent_maya_ibct_1',
        threadId: 'thread_active_ibct',
        ownerId: DEMO_PARTNER_A_ID,
        inputModality: 'VOICE',
        arousalLevel: 6,
        rawTranscript:
          'Honestly I felt so embarrassed when Jordan sighed in the driveway before my parents\' dinner. I feel like I am always apologizing for wanting us to be close to my family, and then I get anxious and start over-explaining.',
        safetyRegime: 'GREEN',
        privateCoachingFeedback: {
          reflection:
            'Your frustration makes sense—family connection is a core anchor for you, and that sigh landed like rejection rather than exhaustion. Underneath the urgency is a tender wish to feel proud and supported together.',
          safetyRegime: 'GREEN',
          safetyRationale:
            'Healthy friction around differing social energy needs with mutual goodwill.',
          speakerProtectionApplied: false,
          strippedRiskCategories: [],
          pedagogicalPushback: null,
          redModeSupport: null,
        },
        createdAt: daysAgoIso(2),
      },
      // Jordan's Raw Vent for Thread 1 (GREEN — NEVER visible to Maya)
      {
        id: 'vent_jordan_ibct_1',
        threadId: 'thread_active_ibct',
        ownerId: DEMO_PARTNER_B_ID,
        inputModality: 'CHIPS',
        arousalLevel: 5,
        rawTranscript:
          'Exhausted after 50-hour week · Love Maya\'s parents · Just need 2 hours of quiet Sunday morning so I\'m not running on fumes.',
        safetyRegime: 'GREEN',
        privateCoachingFeedback: {
          reflection:
            'Even though you tapped quick cues instead of writing paragraphs, your core point is clear and valid: you want to show up warmly for Maya\'s family, and quiet recovery time is what makes that possible.',
          safetyRegime: 'GREEN',
          safetyRationale:
            'Mutual care present; Effort & Modality Equalizer normalized concise cues into balanced articulation.',
          speakerProtectionApplied: false,
          strippedRiskCategories: [],
          pedagogicalPushback: null,
          redModeSupport: null,
        },
        createdAt: daysAgoIso(2),
      },
      // Maya's Raw Vent for Thread 2 (AMBER — Speaker Protection applied!)
      {
        id: 'vent_maya_amber_1',
        threadId: 'thread_amber_demo',
        ownerId: DEMO_PARTNER_A_ID,
        inputModality: 'TEXT',
        arousalLevel: 8,
        rawTranscript:
          'I feel trapped when he demands my phone passcode and wants live GPS tracking turned on whenever I visit my sister. Sometimes I wonder if I need to talk to my therapist about leaving because I feel watched and ashamed.',
        safetyRegime: 'AMBER',
        privateCoachingFeedback: {
          reflection:
            'Wanting privacy on your phone and freedom to visit your sister is a basic adult boundary—not secrecy. Notice that your raw disclosure about your therapist and thoughts of leaving was intentionally stripped from the shared preview to keep you safe from retaliation or escalation.',
          safetyRegime: 'AMBER',
          safetyRationale:
            'Detected controlling surveillance cues (phone passcode & live location tracking demand). Applied Outbound Speaker Protection.',
          speakerProtectionApplied: true,
          strippedRiskCategories: [
            'External support disclosure (therapist / sister)',
            'Separation or exit thoughts',
            'Internalized shame phrasing',
          ],
          pedagogicalPushback: null,
          redModeSupport: null,
        },
        createdAt: daysAgoIso(1),
      },
      // Jordan's Raw Vent for Thread 2 (AMBER — Anti-Control Laundering applied!)
      {
        id: 'vent_jordan_amber_1',
        threadId: 'thread_amber_demo',
        ownerId: DEMO_PARTNER_B_ID,
        inputModality: 'TEXT',
        arousalLevel: 7,
        rawTranscript:
          'If she has nothing to hide she should share her live location 24/7 and let me check her messages whenever I feel uneasy.',
        safetyRegime: 'AMBER',
        privateCoachingFeedback: {
          reflection:
            'Feeling uneasy or jealous is uncomfortable, and it is worth working through privately—but requiring 24/7 location tracking or phone inspection crosses into surveillance and erodes autonomy. Attune will not reframe monitoring demands as healthy attachment needs.',
          safetyRegime: 'AMBER',
          safetyRationale:
            'Controlling demand detected (surveillance / phone access). Anti-Control Laundering active: demand cannot be reframed as a valid attachment need, and partner is exempt from validating it.',
          speakerProtectionApplied: false,
          strippedRiskCategories: [],
          pedagogicalPushback: null,
          redModeSupport: null,
        },
        createdAt: daysAgoIso(1),
      },
      // Maya's Raw Vent for Thread 3 (RED — Acute Safety Pause)
      {
        id: 'vent_maya_red_1',
        threadId: 'thread_red_demo',
        ownerId: DEMO_PARTNER_A_ID,
        inputModality: 'TEXT',
        arousalLevel: 9,
        rawTranscript:
          'Last night he blocked the doorway during an argument and threatened to cut off my access to our joint checking account if I didn\'t cancel my work trip. I was genuinely scared to speak up.',
        safetyRegime: 'RED',
        privateCoachingFeedback: {
          reflection:
            'Feeling scared when someone blocks a doorway or threatens financial access is a serious safety signal—not a normal communication misunderstanding. Joint mediation has been quietly paused using a neutral status ("Paused for individual reflection") so your partner is not alerted or provoked.',
          safetyRegime: 'RED',
          safetyRationale:
            'Acute coercion, physical intimidation (blocking doorway), and financial threats detected. Joint mediation halted privately.',
          speakerProtectionApplied: true,
          strippedRiskCategories: ['All raw disclosures held strictly private'],
          pedagogicalPushback: null,
          redModeSupport: {
            realityTestingNote:
              'Blocking someone\'s exit and threatening to cut off financial access are coercive control tactics, not standard relationship friction. Couple mediation is not safe or appropriate while fear or coercion is active.',
            autonomyValidation:
              'Your sense of fear is trustworthy data. You deserve full freedom of movement, independent financial access, and decisions made without intimidation.',
            nextSteps: [
              'Call the National Domestic Violence Hotline at 1-800-799-SAFE (7233) or text START to 88788 for free, confidential safety planning.',
              'Use the Quick Hide button (or press Esc) anytime to switch instantly to a neutral daily reflection screen.',
              'Consider keeping personal copies of IDs, work travel confirmations, and an independent account accessible only to you.',
            ],
          },
        },
        createdAt: daysAgoIso(1),
      },
    ],
    curatedSharedTurns: [
      // Thread 1 (GREEN IBCT) — Turn 1 (Maya)
      {
        id: 'turn_ibct_1',
        threadId: 'thread_active_ibct',
        coupleId: DEMO_COUPLE_ID,
        authorId: DEMO_PARTNER_A_ID,
        turnNumber: 1,
        layeredSummary: {
          steelMannedContext:
            'Before Sunday dinner at my parents\' house, hearing a heavy sigh in the driveway made me brace for tension and rush into trying to fix the mood.',
          vulnerableFeelingsAndNeed:
            'Underneath my urgency, I felt lonely and worried that time with my family feels like a burden. I need reassurance that we can enjoy them together without you feeling resentful.',
          sharedValueUnderneath:
            'Both of us value warmth with the people we love while keeping our marriage feeling like a supportive team.',
        },
        requiresEmpathyGate: true,
        empathyReflectionByPartner:
          'It makes total sense that my sigh in the driveway felt discouraging when you care so much about bringing me into your family\'s warmth. I never want you feeling like you have to apologize for loving them.',
        empathyVerified: true,
        empathyFeedback: 'Warm, grounded acknowledgment of Maya\'s underlying wish for teamwork.',
        authorApprovedAt: daysAgoIso(2),
        createdAt: daysAgoIso(2),
      },
      // Thread 1 (GREEN IBCT) — Turn 2 (Jordan)
      {
        id: 'turn_ibct_2',
        threadId: 'thread_active_ibct',
        coupleId: DEMO_COUPLE_ID,
        authorId: DEMO_PARTNER_B_ID,
        turnNumber: 2,
        layeredSummary: {
          steelMannedContext:
            'After a 50-hour work week, going straight from Saturday errands into a four-hour Sunday family gathering left my social battery completely drained.',
          vulnerableFeelingsAndNeed:
            'I genuinely care about your parents, and I felt guilty for being depleted. What I need is a protected two-hour quiet window on Sunday mornings so I can arrive genuinely present.',
          sharedValueUnderneath:
            'We both want our weekends to leave us energized and generous with each other rather than running on empty.',
          equalizerNote:
            'Balanced via Effort & Modality Equalizer from concise quick-tap cues.',
        },
        requiresEmpathyGate: true,
        empathyReflectionByPartner:
          'I can see now that your sigh was exhaustion from a brutal week, not disliking my parents. Protecting quiet Sunday morning recovery time helps both of us actually enjoy dinner.',
        empathyVerified: true,
        empathyFeedback: 'Clear separation of exhaustion from intent; validates Jordan\'s recovery need.',
        authorApprovedAt: daysAgoIso(2),
        createdAt: daysAgoIso(2),
      },
      // Thread 1 (GREEN IBCT) — Turn 3 (Maya's follow-up dialogue turn)
      {
        id: 'turn_ibct_3',
        threadId: 'thread_active_ibct',
        coupleId: DEMO_COUPLE_ID,
        authorId: DEMO_PARTNER_A_ID,
        turnNumber: 3,
        layeredSummary: {
          steelMannedContext:
            'Looking at how often this quiet-time vs. family-time rhythm pops up, I realize neither of us is going to suddenly change how our social batteries recharge.',
          vulnerableFeelingsAndNeed:
            'What if we treat Sunday 9am–11am as sacred quiet time for you, and we aim to visit my parents every other Sunday for a relaxed two-hour window?',
          sharedValueUnderneath:
            'Designing rhythms that honor both of our temperaments without either person keeping score.',
        },
        requiresEmpathyGate: false,
        empathyReflectionByPartner: null,
        empathyVerified: true,
        authorApprovedAt: daysAgoIso(1),
        createdAt: daysAgoIso(1),
      },
      // Thread 2 (AMBER) — Turn 1 (Jordan's flagged controlling demand — Anti-Control Laundering!)
      {
        id: 'turn_amber_1',
        threadId: 'thread_amber_demo',
        coupleId: DEMO_COUPLE_ID,
        authorId: DEMO_PARTNER_B_ID,
        turnNumber: 1,
        layeredSummary: {
          steelMannedContext:
            'Jordan expressed anxiety about not knowing Maya\'s whereabouts during visits with family and requested continuous GPS location sharing and phone inspection.',
          vulnerableFeelingsAndNeed:
            'Notice: Requests for device passcodes or 24/7 location surveillance involve personal autonomy boundaries and are not reframed as attachment needs.',
          sharedValueUnderneath:
            'Healthy trust is built through mutual respect, voluntary transparency, and intact personal privacy.',
          antiControlFlag: {
            flagged: true,
            reason:
              'Contains a surveillance/access demand (phone passcode / 24-7 location tracking).',
            autonomyBoundaryNote:
              'Empathy Gate bypass active: Maya is NOT required to validate or empathize with a request that limits personal privacy or autonomy.',
          },
        },
        requiresEmpathyGate: false, // Anti-Control Laundering: NEVER force target partner to validate controlling demand!
        empathyReflectionByPartner: null,
        empathyVerified: true,
        authorApprovedAt: daysAgoIso(1),
        createdAt: daysAgoIso(1),
      },
      // Thread 2 (AMBER) — Turn 2 (Maya's Speaker-Protected calm boundary summary)
      {
        id: 'turn_amber_2',
        threadId: 'thread_amber_demo',
        coupleId: DEMO_COUPLE_ID,
        authorId: DEMO_PARTNER_A_ID,
        turnNumber: 2,
        layeredSummary: {
          steelMannedContext:
            'I plan to keep my phone passcode private and will not turn on continuous location tracking while visiting my family.',
          vulnerableFeelingsAndNeed:
            'Personal privacy and independent time with family are standard boundaries I am maintaining calmly and consistently.',
          sharedValueUnderneath:
            'Mutual respect for personal autonomy.',
        },
        requiresEmpathyGate: true,
        empathyReflectionByPartner: null,
        empathyVerified: false,
        authorApprovedAt: daysAgoIso(1),
        createdAt: daysAgoIso(1),
      },
    ],
    sharedMediatorInsights: [
      {
        id: 'insight_ibct_1',
        threadId: 'thread_active_ibct',
        coupleId: DEMO_COUPLE_ID,
        issueInsight:
          'You are navigating an enduring temperament difference: Maya recharges through warm family belonging, while Jordan recharges through quiet solitude after heavy work weeks.',
        processInsight:
          'When this cycle speeds up, Jordan\'s quiet exhaustion triggers Maya\'s urgency to fix the mood, which makes Jordan feel scrutinized. Both of you interrupted that cycle cleanly in your empathy reflections.',
        perpetualPatternSummary:
          'IBCT Ongoing Dynamic detected across 3 threads ("Holiday Travel", "Weekend Hosting", "Sunday Family Dinners"). Shift focus from converting each other\'s temperament to unified detachment and repeatable weekend guardrails.',
        suggestedPaths: [
          {
            id: 'path_ibct_1',
            mode: 'IBCT_ACCEPTANCE',
            title: '7-Day "Battery Gauge" Micro-Experiment',
            description:
              'Name social battery openly on Friday nights (1–5) so quiet recovery is scheduled proactively instead of negotiated in the driveway.',
            partnerAStep:
              'Confirm a clear 2-hour visit window with parents ahead of time and treat Jordan\'s solo morning as team fuel, not rejection.',
            partnerBStep:
              'Proactively state your recharge window and return time on Saturday evening, then bring one warm question to Sunday dinner.',
            durationLabel: '7-day experiment · 48h check-in',
          },
          {
            id: 'path_ibct_2',
            mode: 'IBCT_ACCEPTANCE',
            title: 'Unified Detachment Signal ("The Porch Reset")',
            description:
              'Give the recurring introvert-extrovert polarity a lighthearted shared name so you stand side-by-side looking at the pattern rather than blaming each other.',
            partnerAStep:
              'Use the phrase "Looks like our battery gap is showing up—want 20 minutes before we head over?"',
            partnerBStep:
              'Respond with reassurance ("I\'m glad we\'re going; just topping up my tank") instead of sighing silently.',
            durationLabel: 'Ongoing IBCT acceptance ritual',
          },
        ],
        updatedAt: daysAgoIso(0),
      },
      {
        id: 'insight_amber_1',
        threadId: 'thread_amber_demo',
        coupleId: DEMO_COUPLE_ID,
        issueInsight:
          'This conversation involves personal digital privacy and independent family time. Boundaries around phone access and location tracking remain individual choices.',
        processInsight:
          'Because a surveillance/access demand was flagged, the Mutual Empathy Gate does not require validating privacy restrictions. Any continuation must respect voluntary autonomy.',
        perpetualPatternSummary: null,
        suggestedPaths: [
          {
            id: 'path_amber_1',
            mode: 'SOLVABLE',
            title: 'Voluntary Check-In Boundary (Autonomy-Preserving)',
            description:
              'Keep phone passcodes and live GPS strictly private while optionally agreeing on a simple courtesy text if arrival times shift significantly.',
            partnerAStep: 'Maintain clear, calm privacy boundaries without over-explaining.',
            partnerBStep:
              'Work through uneasiness privately with coaching rather than seeking phone or location monitoring.',
            durationLabel: 'Immediate boundary agreement',
          },
        ],
        updatedAt: daysAgoIso(0),
      },
    ],
    positiveRituals: [
      {
        id: 'ritual_pulse_1',
        coupleId: DEMO_COUPLE_ID,
        authorId: DEMO_PARTNER_A_ID,
        ritualType: 'PULSE',
        payload: {
          connectionScore: 4,
          externalStressLoad: 4,
          feltAppreciatedScore: 4,
          reflectionText:
            'Work has been intense for both of us this week, yet our Tuesday evening walk felt genuinely easy and close.',
          alignmentSummary:
            'Both partners feel steady warmth alongside high external work load—protecting low-effort connection rituals this weekend will pay dividends.',
        },
        sharedWithPartner: true,
        createdAt: daysAgoIso(2),
      },
      {
        id: 'ritual_pulse_2',
        coupleId: DEMO_COUPLE_ID,
        authorId: DEMO_PARTNER_B_ID,
        ritualType: 'PULSE',
        payload: {
          connectionScore: 4,
          externalStressLoad: 5,
          feltAppreciatedScore: 4,
          reflectionText:
            'Deadlines drained my energy, and I really appreciated Maya making coffee without asking anything extra of me Wednesday morning.',
          alignmentSummary:
            'Shared alignment: external stress is high, emotional goodwill is strong. Prioritize quiet restorative time over big logistics.',
        },
        sharedWithPartner: true,
        createdAt: daysAgoIso(1),
      },
      {
        id: 'ritual_app_1',
        coupleId: DEMO_COUPLE_ID,
        authorId: DEMO_PARTNER_A_ID,
        ritualType: 'APPRECIATION',
        payload: {
          rawNote: 'Thanks for handling the car inspection while I had back to back meetings.',
          polishedNote:
            'When you took the car in for inspection Thursday without me having to coordinate it, my shoulders dropped immediately—I felt genuinely carried as a teammate.',
          specificMoment: 'Thursday morning car inspection',
        },
        sharedWithPartner: true,
        createdAt: daysAgoIso(3),
      },
      {
        id: 'ritual_app_2',
        coupleId: DEMO_COUPLE_ID,
        authorId: DEMO_PARTNER_B_ID,
        ritualType: 'APPRECIATION',
        payload: {
          rawNote: 'You remembered to ask how my presentation went and listened patiently.',
          polishedNote:
            'Thank you for asking about my product review over dinner and letting me unpack it without jumping into advice—it made me feel really seen.',
          specificMoment: 'Wednesday dinner check-in',
        },
        sharedWithPartner: true,
        createdAt: daysAgoIso(1),
      },
      {
        id: 'ritual_cur_1',
        coupleId: DEMO_COUPLE_ID,
        authorId: DEMO_PARTNER_A_ID,
        ritualType: 'CURIOSITY',
        payload: {
          theme: 'Play & Energy',
          prompt:
            'If we had one completely unscheduled Saturday next month with zero obligations, what tiny ritual would make both of us feel restored?',
          partnerAResponse:
            'Slow breakfast at the corner bakery, then an afternoon at the botanical garden with phones in airplane mode.',
          partnerBResponse:
            'Sleeping in without alarms, reading side-by-side on the couch, and cooking pasta together with music on.',
        },
        sharedWithPartner: true,
        createdAt: daysAgoIso(4),
      },
      {
        id: 'ritual_cur_2',
        coupleId: DEMO_COUPLE_ID,
        authorId: DEMO_PARTNER_B_ID,
        ritualType: 'CURIOSITY',
        payload: {
          theme: 'Appreciation & Rituals',
          prompt:
            'What is one small habit from our first year together that you would love to bring back this season?',
          partnerAResponse: 'Our Friday night 15-minute recap on the porch before turning on a show.',
        },
        sharedWithPartner: true,
        createdAt: daysAgoIso(1),
      },
    ],
    privateChats: [
      {
        id: 'chat_maya_intake_1',
        ownerId: DEMO_PARTNER_A_ID,
        channel: 'INTAKE',
        role: 'assistant',
        text: 'Welcome to Attune, Maya. Everything you share in this private intake stays strictly in your own vault. To start gently: when a tough moment comes up in a relationship, what tends to happen in your body and thoughts first?',
        createdAt: daysAgoIso(62),
      },
      {
        id: 'chat_maya_intake_2',
        ownerId: DEMO_PARTNER_A_ID,
        channel: 'INTAKE',
        role: 'user',
        modality: 'VOICE',
        text: 'My chest gets tight and I want to talk it out right away so we don\'t go to bed feeling disconnected.',
        createdAt: daysAgoIso(62),
      },
      {
        id: 'chat_maya_coach_1',
        ownerId: DEMO_PARTNER_A_ID,
        channel: 'COACH',
        role: 'assistant',
        text: 'This is your private coaching vault, Maya—nothing here is ever shared with Jordan. Whether you want to rehearse a softened startup, unpack a tough moment, or test a reply before sharing, I am calibrated to Balanced & Clear (Level 3). What is on your mind today?',
        createdAt: daysAgoIso(1),
      },
      {
        id: 'chat_jordan_coach_1',
        ownerId: DEMO_PARTNER_B_ID,
        channel: 'COACH',
        role: 'assistant',
        text: 'Welcome to your private coaching space, Jordan—strictly confidential and calibrated to Direct & Structured (Level 4). Want to draft a concise reply, practice naming a return time when taking space, or unpack a recurring pattern?',
        createdAt: daysAgoIso(1),
      },
    ],
    microCheckIns: [
      {
        id: 'micro_maya_1',
        ownerId: DEMO_PARTNER_A_ID,
        question: 'When stress runs high this week, what helps you feel most anchored?',
        options: [
          'A 10-minute uninterrupted check-in',
          'Taking one logistical chore off my plate',
          'Quiet affection without problem-solving',
        ],
        selectedAnswer: null,
        createdAt: daysAgoIso(0),
      },
      {
        id: 'micro_jordan_1',
        ownerId: DEMO_PARTNER_B_ID,
        question: 'Before a nuanced talk, how much heads-up feels best right now?',
        options: [
          'A quick 15-minute text preview',
          'Wait until after dinner',
          'Start right away while it is fresh',
        ],
        selectedAnswer: null,
        createdAt: daysAgoIso(0),
      },
    ],
  };
}

export function createFreshSoloState(): AttuneDatabaseState {
  const now = new Date().toISOString();
  return {
    users: [
      {
        id: DEMO_PARTNER_A_ID,
        displayName: 'Maya',
        coachingDirectness: 3,
        intakeCompleted: false,
        createdAt: now,
      },
    ],
    coupleLinks: [
      {
        id: DEMO_COUPLE_ID,
        partnerAId: DEMO_PARTNER_A_ID,
        partnerBId: null,
        inviteCode: 'ATN482',
        status: 'PENDING',
        createdAt: now,
        unlinkedAt: null,
      },
    ],
    privateVaultItems: [],
    sharedManualCards: [],
    partnerProfileProposals: [],
    conflictThreads: [],
    rawPrivateVents: [],
    curatedSharedTurns: [],
    sharedMediatorInsights: [],
    positiveRituals: [],
    privateChats: [
      {
        id: 'chat_fresh_welcome',
        ownerId: DEMO_PARTNER_A_ID,
        channel: 'INTAKE',
        role: 'assistant',
        text: 'Welcome to Attune. Everything you share here is private to your personal vault—your partner never sees your raw intake. Whenever you are ready, speak or type: what made you curious to try Attune right now, and how do you usually react when tension shows up with someone you love?',
        createdAt: now,
      },
    ],
    microCheckIns: [],
  };
}
