import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  HandHeart,
  Lightbulb,
  Lock,
  MessageSquarePlus,
  Mic,
  Phone,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Square,
  Users,
} from 'lucide-react';
import {
  computeDeterministicThemeEmbedding,
  detectPerpetualDynamic,
  detectSensitiveDisclosureReinsertion,
  findTriggeredOverriddenTraits,
} from '../lib/clinicalRules';
import { useVoiceCapture } from '../hooks/useVoiceCapture';
import {
  callPrivateCoachPipeline,
  callSafetyCuratorPipeline,
  callSharedMediatorPipeline,
  type CuratorResponse,
} from '../services/aiClient';
import type { ScopedViewerSnapshot } from '../storage/StorageRepository';
import type {
  ActivePerspective,
  ConflictThread,
  CuratedSharedTurn,
  InputModality,
  LayeredSummary,
  RawPrivateVent,
  SharedMediatorInsight,
} from '../types/attune';
import { GroundingPacer } from './GroundingPacer';
import {
  PreviewSignpost,
  PrivateVaultSignpost,
  SharedSpaceSignpost,
} from './PrivacySignpost';

interface MediationWorkspaceProps {
  snapshot: ScopedViewerSnapshot;
  perspective: ActivePerspective;
  initialThreadId?: string | null;
  onSaveThread: (thread: ConflictThread) => Promise<void>;
  onSaveRawVent: (vent: RawPrivateVent) => Promise<void>;
  onSaveSharedTurn: (turn: CuratedSharedTurn) => Promise<void>;
  onSaveMediatorInsight: (insight: SharedMediatorInsight) => Promise<void>;
  onTriggerQuickHide: () => void;
}

const QUICK_EQUALIZER_CHIPS = [
  'Feeling drained and overloaded this week',
  'Want us on the same team, not keeping score',
  'Need a clear plan before the weekend starts',
  'Felt sidelined when plans shifted last minute',
  'Need 30 minutes of quiet space with a return time',
  'Care deeply about my partner and want to repair',
];

const TOPIC_TAG_OPTIONS = [
  'alone-time',
  'extended-family',
  'social-battery',
  'chores-mental-load',
  'finances',
  'communication-pace',
  'privacy',
  'intimacy-pace',
];

export function MediationWorkspace({
  snapshot,
  perspective,
  initialThreadId,
  onSaveThread,
  onSaveRawVent,
  onSaveSharedTurn,
  onSaveMediatorInsight,
  onTriggerQuickHide,
}: MediationWorkspaceProps) {
  const {
    viewer,
    partner,
    coupleLink,
    ownVaultItems,
    ownOverriddenTraits,
    ownManualCards,
    partnerApprovedManualCards,
    threads,
    ownRawVents,
    visibleSharedTurns,
    mediatorInsights,
  } = snapshot;

  const isCoPresent = perspective === 'CO_PRESENT';

  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(
    initialThreadId ?? threads[0]?.id ?? null
  );
  const [creatingNew, setCreatingNew] = useState(false);

  // Stage A — New Vent / Capture State
  const [newTitle, setNewTitle] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>(['alone-time']);
  const [modality, setModality] = useState<InputModality>('TEXT');
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [rawVentText, setRawVentText] = useState('');
  const [arousalLevel, setArousalLevel] = useState(5);
  const [pacerUnlocked, setPacerUnlocked] = useState(false);
  const [curating, setCurating] = useState(false);
  const [curateError, setCurateError] = useState<string | null>(null);

  // Stage B — Safety Curation Preview & Sign-Off State
  const [pendingCuration, setPendingCuration] = useState<{
    threadId: string;
    threadTitle: string;
    tags: string[];
    rawVentId: string;
    response: CuratorResponse;
    editedSummary: LayeredSummary;
  } | null>(null);
  const [refinementText, setRefinementText] = useState('');

  // Stage C — Mutual Empathy Gate State
  const [empathyDrafts, setEmpathyDrafts] = useState<Record<string, string>>({});
  const [empathySubmittingId, setEmpathySubmittingId] = useState<string | null>(
    null
  );
  const [empathyError, setEmpathyError] = useState<string | null>(null);

  // Stage D — Ongoing Dialogue + Inline Private Reply Coach Drawer
  const [replyDrawerOpen, setReplyDrawerOpen] = useState(false);
  const [replyRawVent, setReplyRawVent] = useState('');
  const [replyArousal, setReplyArousal] = useState(4);
  const [replyCoachLoading, setReplyCoachLoading] = useState(false);
  const [replyCoachResult, setReplyCoachResult] = useState<{
    coachReply: string;
    softened: string;
    pushback?: {
      triggeredTraitTitle: string;
      socraticQuestion: string;
      microSkillLesson: string;
    } | null;
  } | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);

  // Stage E — Mediator Refresh & Flexible Closure State
  const [mediatorLoading, setMediatorLoading] = useState(false);
  const [mediatorError, setMediatorError] = useState<string | null>(null);
  const [closureTakeaway, setClosureTakeaway] = useState('');
  const [closureSaving, setClosureSaving] = useState(false);

  const voice = useVoiceCapture();

  useEffect(() => {
    if (initialThreadId) {
      setSelectedThreadId(initialThreadId);
      setCreatingNew(false);
    }
  }, [initialThreadId]);

  useEffect(() => {
    if (
      !creatingNew &&
      (!selectedThreadId || !threads.some((t) => t.id === selectedThreadId))
    ) {
      setSelectedThreadId(threads[0]?.id ?? null);
    }
  }, [threads, selectedThreadId, creatingNew]);

  const activeThread = creatingNew
    ? null
    : threads.find((t) => t.id === selectedThreadId) ?? null;

  const threadTurns = activeThread
    ? visibleSharedTurns.filter(
        (t) => t.threadId === activeThread.id && Boolean(t.authorApprovedAt)
      )
    : [];

  const threadOwnRawVents = activeThread
    ? ownRawVents.filter((v) => v.threadId === activeThread.id)
    : [];

  const activeInsight = activeThread
    ? mediatorInsights.find((i) => i.threadId === activeThread.id) ?? null
    : null;

  const redVentForActiveThread = threadOwnRawVents.find(
    (v) => v.safetyRegime === 'RED'
  );

  const userNameMap: Record<string, string> = {
    [viewer.id]: viewer.displayName,
    ...(partner ? { [partner.id]: partner.displayName } : {}),
  };

  const partnerAName =
    coupleLink && coupleLink.partnerAId === viewer.id
      ? viewer.displayName
      : partner?.displayName ?? viewer.displayName;
  const partnerBName =
    coupleLink && coupleLink.partnerBId === viewer.id
      ? viewer.displayName
      : partner?.displayName ?? 'Partner';

  // Check if Empathy Gate is unlocked (all required turns verified, OR solo rehearsal mode, OR anti-control bypass)
  const partnerTurnsRequiringEmpathy = threadTurns.filter(
    (t) =>
      t.authorId !== viewer.id &&
      t.requiresEmpathyGate &&
      !t.layeredSummary.antiControlFlag?.flagged
  );
  const unverifiedPartnerTurns = partnerTurnsRequiringEmpathy.filter(
    (t) => !t.empathyVerified
  );
  const allRequiredEmpathyComplete = threadTurns
    .filter(
      (t) => t.requiresEmpathyGate && !t.layeredSummary.antiControlFlag?.flagged
    )
    .every((t) => t.empathyVerified);

  const solutionsUnlocked =
    !partner || // Solo Rehearsal mode unlocks directly
    (threadTurns.length > 0 && allRequiredEmpathyComplete);

  // Retaliation-risk check when author edits an AMBER summary preview
  const amberRiskCheck = pendingCuration
    ? detectSensitiveDisclosureReinsertion(
        `${pendingCuration.editedSummary.steelMannedContext} ${pendingCuration.editedSummary.vulnerableFeelingsAndNeed} ${pendingCuration.editedSummary.sharedValueUnderneath}`,
        pendingCuration.response.safetyRegime
      )
    : { hasRisk: false, warnings: [] };

  async function handleRunCuration(params?: {
    audioBase64?: string;
    audioMimeType?: string;
    refinementInstruction?: string;
  }) {
    const combinedRaw =
      modality === 'CHIPS'
        ? selectedChips.join(' · ')
        : rawVentText.trim() || voice.liveTranscript.trim();

    if (!combinedRaw && !params?.audioBase64) {
      setCurateError(
        'Speak, type, or tap at least one quick cue so Attune can help curate your perspective.'
      );
      return;
    }

    const threadId = activeThread?.id ?? `thread_${Date.now()}`;
    const titleToUse =
      activeThread?.title || newTitle.trim() || 'Shared Conversation';
    const tagsToUse = activeThread?.topicTags ?? selectedTags;

    setCurateError(null);
    setCurating(true);

    const triggered = findTriggeredOverriddenTraits(
      combinedRaw,
      ownOverriddenTraits
    );

    try {
      const response = await callSafetyCuratorPipeline({
        author: viewer,
        authorVaultItems: ownVaultItems,
        authorOverriddenTraits: ownOverriddenTraits,
        threadTitle: titleToUse,
        inputModality: modality,
        arousalLevel,
        rawTranscript: combinedRaw,
        audioBase64: params?.audioBase64,
        audioMimeType: params?.audioMimeType,
        refinementInstruction: params?.refinementInstruction,
        triggeredOverriddenTrait: triggered[0] ?? null,
      });

      const rawVentId = `vent_${viewer.id}_${Date.now()}`;
      const embedding = computeDeterministicThemeEmbedding(
        response.suggestedTopicTags.length > 0
          ? response.suggestedTopicTags
          : tagsToUse,
        titleToUse
      );
      const mergedTags = Array.from(
        new Set([...tagsToUse, ...response.suggestedTopicTags])
      ).slice(0, 6);
      const perpetual = detectPerpetualDynamic(
        threadId,
        mergedTags,
        embedding,
        threads
      );

      // Save thread record (if RED, use neutral non-accusatory title/status!)
      const isRed = response.safetyRegime === 'RED';
      const threadToSave: ConflictThread = activeThread
        ? {
            ...activeThread,
            title: isRed ? 'Paused for individual reflection' : activeThread.title,
            status: isRed ? 'PAUSED_INDIVIDUAL' : activeThread.status,
            isPerpetualIbctMode: isRed
              ? false
              : activeThread.isPerpetualIbctMode || perpetual.isPerpetual,
            perpetualDetectionReason:
              activeThread.perpetualDetectionReason ?? perpetual.reason,
          }
        : {
            id: threadId,
            coupleId: coupleLink?.status === 'ACTIVE' ? coupleLink.id : null,
            createdBy: viewer.id,
            title: isRed ? 'Paused for individual reflection' : titleToUse,
            topicTags: isRed ? ['individual-reflection'] : mergedTags,
            themeEmbedding: embedding,
            isPerpetualIbctMode: !isRed && perpetual.isPerpetual,
            perpetualDetectionReason: isRed ? null : perpetual.reason,
            status: isRed ? 'PAUSED_INDIVIDUAL' : 'INTAKE',
            closureArtifact: null,
            followupDueAt: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };

      await onSaveThread(threadToSave);

      // Save raw private vent STRICTLY into owner's private vault
      await onSaveRawVent({
        id: rawVentId,
        threadId,
        ownerId: viewer.id,
        inputModality: modality,
        arousalLevel,
        rawTranscript: response.transcribedRawText || combinedRaw,
        safetyRegime: response.safetyRegime,
        privateCoachingFeedback: response.privateCoachingFeedback,
        createdAt: new Date().toISOString(),
      });

      if (isRed) {
        // RED regime: halt joint sharing immediately and open the thread in private safety view
        setPendingCuration(null);
        setCreatingNew(false);
        setSelectedThreadId(threadId);
        setRawVentText('');
        setSelectedChips([]);
      } else {
        setPendingCuration({
          threadId,
          threadTitle: titleToUse,
          tags: mergedTags,
          rawVentId,
          response,
          editedSummary: { ...response.curatedSummary },
        });
      }
    } catch (err) {
      setCurateError(
        err instanceof Error ? err.message : 'Unable to curate your vent right now.'
      );
    } finally {
      setCurating(false);
    }
  }

  async function handleApproveAndShareSummary() {
    if (!pendingCuration) return;

    const existingTurnsForThread = visibleSharedTurns.filter(
      (t) => t.threadId === pendingCuration.threadId
    );
    const nextTurnNum = existingTurnsForThread.length + 1;

    const newTurn: CuratedSharedTurn = {
      id: `turn_${viewer.id}_${Date.now()}`,
      threadId: pendingCuration.threadId,
      coupleId: coupleLink?.status === 'ACTIVE' ? coupleLink.id : null,
      authorId: viewer.id,
      turnNumber: nextTurnNum,
      layeredSummary: pendingCuration.editedSummary,
      requiresEmpathyGate: pendingCuration.response.requiresEmpathyGate,
      empathyReflectionByPartner: null,
      empathyVerified: !pendingCuration.response.requiresEmpathyGate,
      authorApprovedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };

    await onSaveSharedTurn(newTurn);

    const targetThread = threads.find((t) => t.id === pendingCuration.threadId);
    if (targetThread) {
      await onSaveThread({
        ...targetThread,
        status: nextTurnNum >= 2 ? 'EMPATHY_GATE' : 'EMPATHY_GATE',
      });
    }

    const updatedTurns = [...existingTurnsForThread, newTurn];
    setPendingCuration(null);
    setCreatingNew(false);
    setSelectedThreadId(pendingCuration.threadId);
    setRawVentText('');
    setNewTitle('');
    setSelectedChips([]);
    setPacerUnlocked(false);

    // Refresh Shared Mediator Dual Insights using ONLY author-approved turns + approved manuals
    await refreshMediatorInsights(
      pendingCuration.threadId,
      pendingCuration.threadTitle,
      updatedTurns,
      targetThread?.isPerpetualIbctMode ?? false,
      targetThread?.perpetualDetectionReason ?? null
    );
  }

  async function refreshMediatorInsights(
    threadId: string,
    threadTitle: string,
    approvedTurns: CuratedSharedTurn[],
    isPerpetual: boolean,
    perpetualReason: string | null
  ) {
    setMediatorLoading(true);
    setMediatorError(null);
    try {
      const approvedCards = [
        ...ownManualCards.filter((c) => c.approvedByOwner),
        ...partnerApprovedManualCards,
      ];
      const res = await callSharedMediatorPipeline({
        action: 'ANALYZE_THREAD',
        threadTitle,
        partnerAName,
        partnerBName,
        isPerpetualIbctMode: isPerpetual,
        perpetualReason,
        turns: approvedTurns,
        manualCards: approvedCards,
        userNamesById: userNameMap,
      });

      await onSaveMediatorInsight({
        id: `insight_${threadId}`,
        threadId,
        coupleId: coupleLink?.status === 'ACTIVE' ? coupleLink.id : null,
        issueInsight: res.issueInsight,
        processInsight: res.processInsight,
        perpetualPatternSummary: res.perpetualPatternSummary,
        suggestedPaths: res.suggestedPaths,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setMediatorError(
        err instanceof Error
          ? err.message
          : 'Shared Mediator insights could not be refreshed.'
      );
    } finally {
      setMediatorLoading(false);
    }
  }

  async function handleVerifyEmpathy(turn: CuratedSharedTurn) {
    const reflection = (empathyDrafts[turn.id] ?? '').trim();
    if (!reflection || !activeThread) return;

    setEmpathyError(null);
    setEmpathySubmittingId(turn.id);
    try {
      const approvedCards = [
        ...ownManualCards.filter((c) => c.approvedByOwner),
        ...partnerApprovedManualCards,
      ];
      const res = await callSharedMediatorPipeline({
        action: 'VERIFY_EMPATHY',
        threadTitle: activeThread.title,
        partnerAName,
        partnerBName,
        isPerpetualIbctMode: activeThread.isPerpetualIbctMode,
        perpetualReason: activeThread.perpetualDetectionReason,
        turns: threadTurns,
        manualCards: approvedCards,
        userNamesById: userNameMap,
        empathySubmission: {
          speakerName: userNameMap[turn.authorId] ?? 'Partner',
          listenerName: viewer.displayName,
          speakerSummary: turn.layeredSummary,
          listenerReflection: reflection,
        },
      });

      const passed = res.empathyVerification?.passed ?? true;
      const feedback =
        res.empathyVerification?.feedback ??
        'Acknowledgment recorded for your partner.';

      await onSaveSharedTurn({
        ...turn,
        empathyReflectionByPartner: reflection,
        empathyVerified: passed,
        empathyFeedback: passed
          ? feedback
          : `${feedback} ${res.empathyVerification?.gentleSuggestion ?? ''}`.trim(),
      });

      if (passed) {
        setEmpathyDrafts((prev) => ({ ...prev, [turn.id]: '' }));
        await onSaveThread({
          ...activeThread,
          status: 'DIALOGUE',
        });
      }
    } catch (err) {
      setEmpathyError(
        err instanceof Error ? err.message : 'Unable to verify empathy reflection.'
      );
    } finally {
      setEmpathySubmittingId(null);
    }
  }

  async function handleCoachMidThreadReply() {
    if (!replyRawVent.trim() || !activeThread) return;
    setReplyError(null);
    setReplyCoachLoading(true);
    const triggered = findTriggeredOverriddenTraits(
      replyRawVent,
      ownOverriddenTraits
    );

    try {
      const res = await callPrivateCoachPipeline({
        currentUser: viewer,
        ownVaultItems,
        ownOverriddenTraits,
        approvedSharedContext: threadTurns.map((t) => ({
          authorLabel: userNameMap[t.authorId] ?? 'Partner',
          summary: t.layeredSummary,
        })),
        recentPrivateMessages: [],
        userMessage: replyRawVent.trim(),
        mode: 'SOFTEN_REPLY',
        triggeredOverriddenTrait: triggered[0] ?? null,
      });

      setReplyCoachResult({
        coachReply: res.coachReply,
        softened: res.suggestedSoftenedReply || replyRawVent.trim(),
        pushback: res.pedagogicalPushback,
      });
    } catch (err) {
      setReplyError(
        err instanceof Error ? err.message : 'Private reply coach unavailable.'
      );
    } finally {
      setReplyCoachLoading(false);
    }
  }

  async function handlePostApprovedReply() {
    if (!activeThread || !replyCoachResult?.softened.trim()) return;

    // Save raw draft privately, post author-approved softened turn to shared thread
    await onSaveRawVent({
      id: `vent_reply_${viewer.id}_${Date.now()}`,
      threadId: activeThread.id,
      ownerId: viewer.id,
      inputModality: 'TEXT',
      arousalLevel: replyArousal,
      rawTranscript: replyRawVent.trim(),
      safetyRegime: 'GREEN',
      privateCoachingFeedback: {
        reflection: replyCoachResult.coachReply,
        safetyRegime: 'GREEN',
        safetyRationale: 'Coached mid-thread dialogue turn.',
        speakerProtectionApplied: false,
        strippedRiskCategories: [],
        pedagogicalPushback: replyCoachResult.pushback ?? null,
      },
      createdAt: new Date().toISOString(),
    });

    const newTurn: CuratedSharedTurn = {
      id: `turn_${viewer.id}_${Date.now()}`,
      threadId: activeThread.id,
      coupleId: coupleLink?.status === 'ACTIVE' ? coupleLink.id : null,
      authorId: viewer.id,
      turnNumber: threadTurns.length + 1,
      layeredSummary: {
        steelMannedContext: replyCoachResult.softened.trim(),
        vulnerableFeelingsAndNeed:
          'Shared directly after private coaching check-in to keep the conversation constructive.',
        sharedValueUnderneath:
          'Staying curious and moving forward together as teammates.',
      },
      requiresEmpathyGate: false,
      empathyReflectionByPartner: null,
      empathyVerified: true,
      authorApprovedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };

    await onSaveSharedTurn(newTurn);
    setReplyRawVent('');
    setReplyCoachResult(null);
    setReplyDrawerOpen(false);
  }

  async function handleAsyncClosure() {
    if (!activeThread || !closureTakeaway.trim()) return;
    setClosureSaving(true);
    const now = new Date().toISOString();
    const followup = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const isPartnerA = coupleLink ? coupleLink.partnerAId === viewer.id : true;

    await onSaveThread({
      ...activeThread,
      status: 'RESOLVED_ASYNC',
      followupDueAt: followup,
      closureArtifact: {
        closureType: 'ASYNC_EXPERIMENT',
        headline: activeThread.isPerpetualIbctMode
          ? '7-Day IBCT Micro-Experiment Agreement'
          : 'Co-Signed Practical Agreement',
        agreedTakeaway: closureTakeaway.trim(),
        experimentDays: 7,
        partnerASignedAt: isPartnerA
          ? now
          : activeThread.closureArtifact?.partnerASignedAt ?? null,
        partnerBSignedAt: !isPartnerA
          ? now
          : activeThread.closureArtifact?.partnerBSignedAt ?? null,
      },
    });
    setClosureTakeaway('');
    setClosureSaving(false);
  }

  async function handleGenerateFaceToFaceBridge() {
    if (!activeThread) return;
    setClosureSaving(true);
    setMediatorError(null);
    try {
      const approvedCards = [
        ...ownManualCards.filter((c) => c.approvedByOwner),
        ...partnerApprovedManualCards,
      ];
      const res = await callSharedMediatorPipeline({
        action: 'GENERATE_BRIDGE_SCRIPT',
        threadTitle: activeThread.title,
        partnerAName,
        partnerBName,
        isPerpetualIbctMode: activeThread.isPerpetualIbctMode,
        perpetualReason: activeThread.perpetualDetectionReason,
        turns: threadTurns,
        manualCards: approvedCards,
        userNamesById: userNameMap,
      });

      await onSaveThread({
        ...activeThread,
        status: 'BRIDGED_OFFLINE',
        closureArtifact: {
          closureType: 'FACE_TO_FACE_BRIDGE',
          headline: '5-Minute Face-to-Face Bridge Script',
          agreedTakeaway:
            'Use this tailored speaker/listener guide to finish the conversation warmly in person.',
          faceToFaceScript: res.faceToFaceScript ?? undefined,
        },
      });
    } catch (err) {
      setMediatorError(
        err instanceof Error
          ? err.message
          : 'Could not generate face-to-face bridge script.'
      );
    } finally {
      setClosureSaving(false);
    }
  }

  async function handleVoiceCaptureForVent() {
    if (voice.isRecording) {
      const payload = await voice.stopRecording();
      if (payload) {
        if (payload.transcript) setRawVentText(payload.transcript);
        if (arousalLevel < 7 || pacerUnlocked) {
          await handleRunCuration({
            audioBase64: payload.base64,
            audioMimeType: payload.mimeType,
          });
        }
      }
    } else {
      await voice.startRecording();
    }
  }

  // =========================================================================
  // CO-PRESENT SIDE-BY-SIDE VIEW (STRICTLY HIDES ALL PRIVATE VAULTS & RAW VENTS)
  // =========================================================================
  if (isCoPresent) {
    const shareableThreads = threads.filter(
      (t) => t.status !== 'PAUSED_INDIVIDUAL'
    );
    const coThread =
      shareableThreads.find((t) => t.id === selectedThreadId) ??
      shareableThreads[0] ??
      null;
    const coTurns = coThread
      ? visibleSharedTurns.filter(
          (t) => t.threadId === coThread.id && Boolean(t.authorApprovedAt)
        )
      : [];
    const coInsight = coThread
      ? mediatorInsights.find((i) => i.threadId === coThread.id) ?? null
      : null;

    const partnerATurns = coTurns.filter(
      (t) => t.authorId === (coupleLink?.partnerAId ?? viewer.id)
    );
    const partnerBTurns = coTurns.filter(
      (t) => t.authorId !== (coupleLink?.partnerAId ?? viewer.id)
    );

    return (
      <div className="space-y-8">
        <header className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-[#385347]">
              <Users className="w-4 h-4" aria-hidden="true" />
              <span>
                Co-Present Side-by-Side Mode · All private vaults, raw vents, and
                coaching notes are completely hidden
              </span>
            </div>
            <h1 className="text-3xl font-medium text-[#1E242B]">
              {coThread?.title ?? 'Shared Conversation Table'}
            </h1>
          </div>
          <select
            value={coThread?.id ?? ''}
            onChange={(e) => setSelectedThreadId(e.target.value)}
            aria-label="Select shared conversation"
            className="min-h-[42px] rounded-xl border border-[#C8D9CF] bg-white px-3.5 text-sm text-[#1E242B]"
          >
            {shareableThreads.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </header>

        {coThread?.isPerpetualIbctMode && (
          <div className="bg-white border border-[#C8D9CF] rounded-2xl p-5 space-y-1.5">
            <p className="text-xs font-semibold text-[#385347]">
              IBCT Ongoing Dynamic & Acceptance Mode
            </p>
            <p className="text-sm text-[#1E242B]">
              {coThread.perpetualDetectionReason}
            </p>
          </div>
        )}

        {coInsight && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E6E1D8] rounded-2xl p-5 space-y-2">
              <p className="text-xs font-semibold text-[#4A6B5D]">
                Issue & Content Insight
              </p>
              <p className="text-sm text-[#1E242B] leading-relaxed">
                {coInsight.issueInsight}
              </p>
            </div>
            <div className="bg-white border border-[#E6E1D8] rounded-2xl p-5 space-y-2">
              <p className="text-xs font-semibold text-[#4A6B5D]">
                Process & Interaction Insight
              </p>
              <p className="text-sm text-[#1E242B] leading-relaxed">
                {coInsight.processInsight}
              </p>
            </div>
          </div>
        )}

        {/* Dual Side-by-Side Columns (Approved Summaries Only) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-4">
            <h2 className="text-xl font-medium text-[#1E242B]">
              {partnerAName}’s Approved Perspectives
            </h2>
            {partnerATurns.length === 0 ? (
              <p className="text-sm text-[#55606B]">
                No approved turns shared yet.
              </p>
            ) : (
              partnerATurns.map((turn) => (
                <div
                  key={turn.id}
                  className="pt-4 first:pt-0 border-t first:border-t-0 border-[#E6E1D8] space-y-2 text-sm"
                >
                  <p className="text-xs text-[#55606B] tabular-nums">
                    Turn {turn.turnNumber}
                  </p>
                  <p className="text-[#1E242B]">
                    <strong className="font-semibold">Context: </strong>
                    {turn.layeredSummary.steelMannedContext}
                  </p>
                  <p className="text-[#1E242B]">
                    <strong className="font-semibold">Underlying Need: </strong>
                    {turn.layeredSummary.vulnerableFeelingsAndNeed}
                  </p>
                  <p className="text-[#385347]">
                    <strong className="font-semibold">Shared Value: </strong>
                    {turn.layeredSummary.sharedValueUnderneath}
                  </p>
                </div>
              ))
            )}
          </div>

          <div className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-4">
            <h2 className="text-xl font-medium text-[#1E242B]">
              {partnerBName}’s Approved Perspectives
            </h2>
            {partnerBTurns.length === 0 ? (
              <p className="text-sm text-[#55606B]">
                No approved turns shared yet.
              </p>
            ) : (
              partnerBTurns.map((turn) => (
                <div
                  key={turn.id}
                  className="pt-4 first:pt-0 border-t first:border-t-0 border-[#E6E1D8] space-y-2 text-sm"
                >
                  <p className="text-xs text-[#55606B] tabular-nums">
                    Turn {turn.turnNumber}
                  </p>
                  <p className="text-[#1E242B]">
                    <strong className="font-semibold">Context: </strong>
                    {turn.layeredSummary.steelMannedContext}
                  </p>
                  <p className="text-[#1E242B]">
                    <strong className="font-semibold">Underlying Need: </strong>
                    {turn.layeredSummary.vulnerableFeelingsAndNeed}
                  </p>
                  <p className="text-[#385347]">
                    <strong className="font-semibold">Shared Value: </strong>
                    {turn.layeredSummary.sharedValueUnderneath}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // INDIVIDUAL PARTNER PERSPECTIVE (PARTNER A OR PARTNER B)
  // =========================================================================
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left Rail: Conflict Threads List */}
      <aside className="lg:col-span-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-2xl font-medium text-[#1E242B]">Mediation</h1>
          <button
            type="button"
            onClick={() => {
              setCreatingNew(true);
              setPendingCuration(null);
              setPacerUnlocked(false);
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#4A6B5D] text-white text-xs font-medium hover:bg-[#385347] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Thread</span>
          </button>
        </div>

        <div className="bg-white border border-[#E6E1D8] rounded-2xl divide-y divide-[#E6E1D8] overflow-hidden">
          {threads.length === 0 ? (
            <div className="p-5 text-sm text-[#55606B]">
              No conversations yet. Click “New Thread” to start privately.
            </div>
          ) : (
            threads.map((thread) => {
              const isSelected = !creatingNew && selectedThreadId === thread.id;
              const statusLabel =
                thread.status === 'PAUSED_INDIVIDUAL'
                  ? 'Individual reflection'
                  : thread.isPerpetualIbctMode
                    ? 'IBCT Ongoing Dynamic'
                    : thread.status === 'EMPATHY_GATE'
                      ? 'Mutual Empathy Gate'
                      : thread.status === 'RESOLVED_ASYNC'
                        ? 'Resolved · 48h Check-In'
                        : thread.status === 'BRIDGED_OFFLINE'
                          ? 'Bridged to In-Person Talk'
                          : 'Active Dialogue';

              return (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => {
                    setCreatingNew(false);
                    setSelectedThreadId(thread.id);
                    setPendingCuration(null);
                  }}
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected
                      ? 'bg-[#EEF4F0]'
                      : 'bg-white hover:bg-[#FAF8F5]'
                  }`}
                >
                  <p className="text-sm font-semibold text-[#1E242B] leading-snug">
                    {thread.title}
                  </p>
                  <p className="text-xs text-[#55606B] mt-1">{statusLabel}</p>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Canvas: Active Multi-Stage Mediation Workspace */}
      <div className="lg:col-span-8 space-y-8">
        {/* STAGE A & B: CREATE NEW THREAD OR ADD PRIVATE RAW CAPTURE */}
        {(creatingNew || !activeThread) && !pendingCuration && (
          <section className="bg-[#EEF2F7] border border-[#CBD5E1] rounded-2xl p-6 space-y-6">
            <div className="space-y-2">
              <PrivateVaultSignpost />
              <h2 className="text-2xl font-medium text-[#1E242B]">
                Stage A · Arousal Check & Private Raw Capture
              </h2>
              <p className="text-sm text-[#55606B]">
                Speak, type, or tap 3 quick prompt chips. Raw vents stay locked in
                your vault forever—nothing reaches{' '}
                {partner?.displayName ?? 'a partner'} until you review and sign off
                on the curated preview.
              </p>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="new-thread-title"
                  className="text-xs font-semibold text-[#334155]"
                >
                  Topic Title
                </label>
                <input
                  id="new-thread-title"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Balancing Sunday family visits with quiet recovery"
                  className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#1E242B]"
                />
              </div>

              {/* Topic Tags for IBCT Perpetual Detection */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#334155]">
                  Theme Tags (used for IBCT recurring pattern detection)
                </p>
                <div className="flex flex-wrap gap-2">
                  {TOPIC_TAG_OPTIONS.map((tag) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          setSelectedTags((prev) =>
                            prev.includes(tag)
                              ? prev.filter((t) => t !== tag)
                              : [...prev, tag]
                          )
                        }
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium border ${
                          active
                            ? 'bg-[#334155] text-white border-[#334155]'
                            : 'bg-white text-[#55606B] border-[#CBD5E1] hover:text-[#1E242B]'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Emotional Heat / Arousal Slider */}
              <div className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <label
                    htmlFor="arousal-slider"
                    className="text-sm font-semibold text-[#1E242B]"
                  >
                    Current Emotional Heat (Physiological Flooding Check)
                  </label>
                  <span className="font-mono text-sm font-semibold text-[#334155] tabular-nums">
                    {arousalLevel}/10
                  </span>
                </div>
                <input
                  id="arousal-slider"
                  type="range"
                  min={1}
                  max={10}
                  value={arousalLevel}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setArousalLevel(next);
                    if (next < 7) setPacerUnlocked(false);
                  }}
                  className="w-full accent-[#334155]"
                />
                <p className="text-xs text-[#55606B]">
                  {arousalLevel >= 7
                    ? 'Heat is 7 or higher — the 60-Second Nervous-System Grounding Pacer will help settle flooding before curating.'
                    : 'Calm enough to reflect clearly (1–6).'}
                </p>
              </div>

              {/* Effort & Modality Equalizer */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#334155]">
                    Input Modality (Effort & Modality Equalizer)
                  </span>
                  <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#CBD5E1] rounded-xl">
                    {(['TEXT', 'VOICE', 'CHIPS'] as InputModality[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setModality(m)}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium ${
                          modality === m
                            ? 'bg-[#334155] text-white'
                            : 'text-[#55606B] hover:text-[#1E242B]'
                        }`}
                      >
                        {m === 'TEXT'
                          ? 'Write'
                          : m === 'VOICE'
                            ? 'Speak'
                            : 'Quick 3-Tap Chips'}
                      </button>
                    ))}
                  </div>
                </div>

                {modality === 'TEXT' && (
                  <textarea
                    rows={4}
                    value={rawVentText}
                    onChange={(e) => setRawVentText(e.target.value)}
                    aria-label="Private raw vent text"
                    placeholder="Say it completely unfiltered. Your partner will never see this raw text..."
                    className="w-full rounded-xl border border-[#CBD5E1] bg-white px-4 py-3 text-sm text-[#1E242B]"
                  />
                )}

                {modality === 'VOICE' && (
                  <div className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleVoiceCaptureForVent}
                        className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-2 ${
                          voice.isRecording
                            ? 'bg-[#8C3B3B] text-white'
                            : 'bg-[#334155] text-white'
                        }`}
                      >
                        {voice.isRecording ? (
                          <>
                            <Square className="w-4 h-4" />
                            <span>Stop Recording</span>
                          </>
                        ) : (
                          <>
                            <Mic className="w-4 h-4" />
                            <span>Record Private Voice Note</span>
                          </>
                        )}
                      </button>
                      <span className="text-xs text-[#55606B]">
                        {voice.isRecording
                          ? voice.liveTranscript || 'Listening...'
                          : 'Brief 10-second notes are equalized into a clear, balanced summary.'}
                      </span>
                    </div>
                    {voice.voiceError && (
                      <p className="text-xs text-[#9A5B13]">{voice.voiceError}</p>
                    )}
                    <textarea
                      rows={3}
                      value={rawVentText}
                      onChange={(e) => setRawVentText(e.target.value)}
                      placeholder="Voice transcript appears here (or edit/type directly)..."
                      aria-label="Voice transcript fallback"
                      className="w-full rounded-lg border border-[#E6E1D8] bg-[#FAF8F5] px-3 py-2 text-sm text-[#1E242B]"
                    />
                  </div>
                )}

                {modality === 'CHIPS' && (
                  <div className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-3">
                    <p className="text-xs text-[#55606B]">
                      Tap 2–3 quick cues—Attune equalizes your brief input so you
                      carry full, articulated weight alongside longer writers:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {QUICK_EQUALIZER_CHIPS.map((chip) => {
                        const chosen = selectedChips.includes(chip);
                        return (
                          <button
                            key={chip}
                            type="button"
                            onClick={() =>
                              setSelectedChips((prev) =>
                                prev.includes(chip)
                                  ? prev.filter((c) => c !== chip)
                                  : [...prev, chip]
                              )
                            }
                            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium border text-left ${
                              chosen
                                ? 'bg-[#334155] text-white border-[#334155]'
                                : 'bg-[#FAF8F5] text-[#1E242B] border-[#E6E1D8] hover:border-[#334155]'
                            }`}
                          >
                            {chip}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Trigger 60-Second Grounding Pacer if Arousal >= 7 */}
              {arousalLevel >= 7 && !pacerUnlocked ? (
                <GroundingPacer
                  arousalLevel={arousalLevel}
                  onComplete={() => setPacerUnlocked(true)}
                />
              ) : (
                <div className="space-y-3">
                  {curateError && (
                    <p className="text-xs text-[#8C3B3B]" role="alert">
                      {curateError}
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={curating}
                    onClick={() => handleRunCuration()}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#334155] text-white text-sm font-medium hover:bg-[#1E293B] inline-flex items-center gap-2 disabled:opacity-60 whitespace-nowrap"
                  >
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {curating
                        ? 'Running Safety Check & Curating Summary...'
                        : 'Curate Healthiest-Version Preview'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

        {/* STAGE B: SAFETY CURATION & MANDATORY AUTHOR SIGN-OFF */}
        {pendingCuration && (
          <section className="space-y-6">
            {/* Private Coaching Reflection */}
            <div className="bg-[#EEF2F7] border border-[#CBD5E1] rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <PrivateVaultSignpost compact />
                <span className="text-xs font-mono font-medium text-[#334155]">
                  Safety Regime: {pendingCuration.response.safetyRegime}
                </span>
              </div>
              <h2 className="text-xl font-medium text-[#1E242B]">
                Private Reflection Before You Share
              </h2>
              <p className="text-sm text-[#1E242B] leading-relaxed">
                {pendingCuration.response.privateCoachingFeedback.reflection}
              </p>

              {pendingCuration.response.privateCoachingFeedback
                .speakerProtectionApplied && (
                <div className="bg-[#FDF5E8] border border-[#EBD4B0] rounded-xl p-4 space-y-1.5 text-xs text-[#9A5B13]">
                  <p className="font-semibold">
                    AMBER Outbound Speaker Protection Applied
                  </p>
                  <p>
                    Sensitive raw disclosures (
                    {pendingCuration.response.privateCoachingFeedback.strippedRiskCategories.join(
                      ', '
                    ) || 'high-risk personal vulnerabilities'}
                    ) were stripped automatically so your shared message stays calm
                    and boundary-safe.
                  </p>
                </div>
              )}

              {pendingCuration.response.curatedSummary.antiControlFlag?.flagged && (
                <div className="bg-[#FDF5E8] border border-[#EBD4B0] rounded-xl p-4 space-y-1.5 text-xs text-[#9A5B13]">
                  <p className="font-semibold">
                    Anti-Control Laundering Guard Active
                  </p>
                  <p>
                    {
                      pendingCuration.response.curatedSummary.antiControlFlag
                        .autonomyBoundaryNote
                    }
                  </p>
                </div>
              )}

              {pendingCuration.response.privateCoachingFeedback
                .pedagogicalPushback && (
                <div className="bg-[#FDF5E8] border border-[#EBD4B0] rounded-xl p-4 space-y-1.5">
                  <p className="text-xs font-semibold text-[#9A5B13] flex items-center gap-1.5">
                    <Lightbulb className="w-4 h-4" />
                    <span>
                      Private Socratic Check-In (
                      {
                        pendingCuration.response.privateCoachingFeedback
                          .pedagogicalPushback.triggeredTraitTitle
                      }
                      )
                    </span>
                  </p>
                  <p className="text-sm text-[#1E242B]">
                    {
                      pendingCuration.response.privateCoachingFeedback
                        .pedagogicalPushback.socraticQuestion
                    }
                  </p>
                </div>
              )}
            </div>

            {/* Editable 3-Layer Outbound Preview + Sign-Off */}
            <div className="bg-white border border-[#C8D9CF] rounded-2xl p-6 space-y-5">
              <div className="space-y-1.5">
                <PreviewSignpost partnerName={partner?.displayName} />
                <h2 className="text-2xl font-medium text-[#1E242B]">
                  Stage B · Review & Sign Off on Outbound Summary
                </h2>
                <p className="text-xs text-[#55606B]">
                  Edit any layer below. Nothing is shared until you click “Approve &
                  Share This Summary.”
                </p>
              </div>

              <div className="space-y-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-[#385347]">
                    1. Steel-Manned Context & Observation
                  </span>
                  <textarea
                    rows={2}
                    value={pendingCuration.editedSummary.steelMannedContext}
                    onChange={(e) =>
                      setPendingCuration({
                        ...pendingCuration,
                        editedSummary: {
                          ...pendingCuration.editedSummary,
                          steelMannedContext: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1E242B]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-[#385347]">
                    2. Vulnerable Primary Feelings & Core Need
                  </span>
                  <textarea
                    rows={2}
                    value={pendingCuration.editedSummary.vulnerableFeelingsAndNeed}
                    onChange={(e) =>
                      setPendingCuration({
                        ...pendingCuration,
                        editedSummary: {
                          ...pendingCuration.editedSummary,
                          vulnerableFeelingsAndNeed: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1E242B]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-[#385347]">
                    3. Shared Relationship Value Underneath
                  </span>
                  <textarea
                    rows={2}
                    value={pendingCuration.editedSummary.sharedValueUnderneath}
                    onChange={(e) =>
                      setPendingCuration({
                        ...pendingCuration,
                        editedSummary: {
                          ...pendingCuration.editedSummary,
                          sharedValueUnderneath: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1E242B]"
                  />
                </label>
              </div>

              {/* AMBER Retaliation-Risk Warning if sensitive disclosure edited back in */}
              {amberRiskCheck.hasRisk && (
                <div
                  className="bg-[#FDF5E8] border border-[#EBD4B0] rounded-xl p-4 space-y-2"
                  role="alert"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#9A5B13]">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Gentle Private Retaliation-Risk Warning</span>
                  </div>
                  <ul className="space-y-1 text-xs text-[#1E242B]">
                    {amberRiskCheck.warnings.map((w) => (
                      <li key={w}>• {w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Ask AI to adjust wording */}
              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#E6E1D8]">
                <input
                  type="text"
                  value={refinementText}
                  onChange={(e) => setRefinementText(e.target.value)}
                  placeholder="Ask AI to soften, shorten, or adjust a phrase..."
                  aria-label="Ask AI to adjust summary"
                  className="flex-1 min-h-[40px] rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] px-3.5 text-sm"
                />
                <button
                  type="button"
                  disabled={curating || !refinementText.trim()}
                  onClick={() => {
                    const instruction = refinementText.trim();
                    setRefinementText('');
                    handleRunCuration({ refinementInstruction: instruction });
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E6E1D8] bg-white text-xs font-medium text-[#1E242B] hover:bg-[#FAF8F5] disabled:opacity-50 whitespace-nowrap"
                >
                  Adjust Preview
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleApproveAndShareSummary}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Approve & Share This Summary</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPendingCuration(null)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E6E1D8] text-sm text-[#55606B] hover:text-[#1E242B]"
                >
                  Keep Private & Discard Preview
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ACTIVE THREAD VIEW (RED SAFETY PAUSE OR STAGES C–E) */}
        {activeThread && !pendingCuration && (
          <div className="space-y-8">
            {/* RED REGIME: PAUSED FOR INDIVIDUAL REFLECTION */}
            {activeThread.status === 'PAUSED_INDIVIDUAL' ? (
              redVentForActiveThread?.privateCoachingFeedback.redModeSupport ? (
                <section className="bg-[#FBF1F1] border border-[#E7C8C8] rounded-2xl p-6 space-y-5">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#8C3B3B]">
                      <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                      <span>
                        Private Safety Support · Your partner only sees “Paused for
                        individual reflection”
                      </span>
                    </div>
                    <h2 className="text-2xl font-medium text-[#1E242B]">
                      Joint mediation has been paused to protect your safety
                    </h2>
                  </div>

                  <div className="bg-white border border-[#E7C8C8] rounded-xl p-4 space-y-3 text-sm text-[#1E242B] leading-relaxed">
                    <p>
                      <strong className="font-semibold">Reality check: </strong>
                      {
                        redVentForActiveThread.privateCoachingFeedback.redModeSupport
                          .realityTestingNote
                      }
                    </p>
                    <p>
                      <strong className="font-semibold">
                        Autonomy validation:{' '}
                      </strong>
                      {
                        redVentForActiveThread.privateCoachingFeedback.redModeSupport
                          .autonomyValidation
                      }
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#8C3B3B]">
                      Confidential Support Options (24/7, Free)
                    </p>
                    <ul className="space-y-2 text-sm text-[#1E242B]">
                      {redVentForActiveThread.privateCoachingFeedback.redModeSupport.nextSteps.map(
                        (step) => (
                          <li key={step} className="flex items-start gap-2">
                            <Phone
                              className="w-4 h-4 text-[#8C3B3B] shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <span>{step}</span>
                          </li>
                        )
                      )}
                    </ul>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onTriggerQuickHide}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#8C3B3B] text-white text-sm font-medium hover:bg-[#732F2F] whitespace-nowrap"
                    >
                      Quick Hide Screen Now (Esc)
                    </button>
                  </div>
                </section>
              ) : (
                /* Partner View of a RED Paused Thread: Completely Neutral, Non-Accusatory */
                <section className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-3">
                  <h2 className="text-2xl font-medium text-[#1E242B]">
                    Paused for individual reflection
                  </h2>
                  <p className="text-sm text-[#55606B] leading-relaxed">
                    This thread is currently paused for individual reflection and
                    self-paced personal coaching. No action is needed from you here.
                  </p>
                </section>
              )
            ) : (
              <>
                {/* THREAD HEADER + PERPETUAL IBCT AUTO-SHIFT BANNER */}
                <section className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <SharedSpaceSignpost partnerName={partner?.displayName} />
                      <h2 className="text-2xl font-medium text-[#1E242B]">
                        {activeThread.title}
                      </h2>
                      <p className="text-xs text-[#55606B]">
                        Themes: {activeThread.topicTags.join(' · ') || 'general'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={mediatorLoading || threadTurns.length === 0}
                      onClick={() =>
                        refreshMediatorInsights(
                          activeThread.id,
                          activeThread.title,
                          threadTurns,
                          activeThread.isPerpetualIbctMode,
                          activeThread.perpetualDetectionReason ?? null
                        )
                      }
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] text-xs font-medium text-[#1E242B] hover:bg-[#EEF4F0] inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          mediatorLoading ? 'animate-spin' : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span>Refresh Mediator Insights</span>
                    </button>
                  </div>

                  {activeThread.isPerpetualIbctMode && (
                    <div className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-xl p-4 space-y-1">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#385347]">
                        <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          Auto-Detected · IBCT Ongoing Dynamic & Acceptance Mode
                        </span>
                      </div>
                      <p className="text-sm text-[#1E242B] leading-relaxed">
                        {activeThread.perpetualDetectionReason}
                      </p>
                    </div>
                  )}

                  {/* Dual Insights: Issue/Content + Process/Handling */}
                  {activeInsight && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E6E1D8]">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[#4A6B5D]">
                          Issue & Content Insight
                        </p>
                        <p className="text-sm text-[#1E242B] leading-relaxed">
                          {activeInsight.issueInsight}
                        </p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[#4A6B5D]">
                          Process & Handling Insight
                        </p>
                        <p className="text-sm text-[#1E242B] leading-relaxed">
                          {activeInsight.processInsight}
                        </p>
                      </div>
                    </div>
                  )}

                  {mediatorError && (
                    <p className="text-xs text-[#8C3B3B]" role="alert">
                      {mediatorError}
                    </p>
                  )}
                </section>

                {/* STAGE C & D: APPROVED SHARED TURNS + MUTUAL EMPATHY GATE */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-medium text-[#1E242B]">
                      Approved Shared Conversation ({threadTurns.length} turns)
                    </h3>
                    <span className="text-xs text-[#55606B]">
                      {solutionsUnlocked
                        ? 'Mutual Empathy Gate Passed'
                        : 'Solutions Locked Until Empathy Gate'}
                    </span>
                  </div>

                  {empathyError && (
                    <p className="text-xs text-[#8C3B3B]" role="alert">
                      {empathyError}
                    </p>
                  )}

                  {threadTurns.map((turn) => {
                    const isOwnTurn = turn.authorId === viewer.id;
                    const authorName = userNameMap[turn.authorId] ?? 'Partner';
                    const isAntiControlFlagged = Boolean(
                      turn.layeredSummary.antiControlFlag?.flagged
                    );
                    const needsMyEmpathy =
                      !isOwnTurn &&
                      turn.requiresEmpathyGate &&
                      !isAntiControlFlagged &&
                      !turn.empathyVerified;

                    return (
                      <article
                        key={turn.id}
                        className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#55606B] tabular-nums">
                          <span>
                            <strong className="text-[#1E242B] font-semibold">
                              {authorName}
                            </strong>{' '}
                            · Turn {turn.turnNumber} · Author-approved
                          </span>
                          {turn.layeredSummary.equalizerNote && (
                            <span className="text-[#385347]">
                              {turn.layeredSummary.equalizerNote}
                            </span>
                          )}
                        </div>

                        <div className="space-y-3 text-sm leading-relaxed text-[#1E242B]">
                          <p>
                            <span className="text-xs font-semibold text-[#55606B] block mb-0.5">
                              1. Context & Observation
                            </span>
                            {turn.layeredSummary.steelMannedContext}
                          </p>
                          <p>
                            <span className="text-xs font-semibold text-[#55606B] block mb-0.5">
                              2. Underlying Feelings & Core Need
                            </span>
                            {turn.layeredSummary.vulnerableFeelingsAndNeed}
                          </p>
                          <p>
                            <span className="text-xs font-semibold text-[#385347] block mb-0.5">
                              3. Shared Value Underneath
                            </span>
                            {turn.layeredSummary.sharedValueUnderneath}
                          </p>
                        </div>

                        {/* Anti-Control Laundering Notice (Bypasses Forced Empathy Validation) */}
                        {isAntiControlFlagged &&
                          turn.layeredSummary.antiControlFlag && (
                            <div className="bg-[#FDF5E8] border border-[#EBD4B0] rounded-xl p-4 space-y-1">
                              <p className="text-xs font-semibold text-[#9A5B13]">
                                Autonomy Protection · Empathy Validation Bypassed
                              </p>
                              <p className="text-xs text-[#1E242B] leading-relaxed">
                                {
                                  turn.layeredSummary.antiControlFlag
                                    .autonomyBoundaryNote
                                }
                              </p>
                            </div>
                          )}

                        {/* Completed Empathy Reflection */}
                        {turn.empathyReflectionByPartner && (
                          <div className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-xl p-4 space-y-1.5">
                            <p className="text-xs font-semibold text-[#385347] flex items-center gap-1.5">
                              <HandHeart className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                Mutual Empathy Reflection{' '}
                                {turn.empathyVerified
                                  ? '· Verified Good Faith'
                                  : '· Revision Suggested'}
                              </span>
                            </p>
                            <p className="text-sm text-[#1E242B]">
                              “{turn.empathyReflectionByPartner}”
                            </p>
                            {turn.empathyFeedback && (
                              <p className="text-xs text-[#55606B]">
                                {turn.empathyFeedback}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Interactive Empathy Gate Input for Partner */}
                        {needsMyEmpathy && (
                          <div className="bg-[#FAF8F5] border border-[#C8D9CF] rounded-xl p-4 space-y-3">
                            <div className="space-y-1">
                              <p className="text-xs font-semibold text-[#385347]">
                                Stage C · Mutual Empathy Gate (Unlocks Solutions)
                              </p>
                              <p className="text-xs text-[#55606B]">
                                Before problem-solving, briefly reflect what makes
                                sense about {authorName}’s underlying concern (you do
                                not have to agree with every detail—just show you
                                heard them).
                              </p>
                            </div>
                            <textarea
                              rows={2}
                              value={empathyDrafts[turn.id] ?? ''}
                              onChange={(e) =>
                                setEmpathyDrafts((prev) => ({
                                  ...prev,
                                  [turn.id]: e.target.value,
                                }))
                              }
                              aria-label={`Empathy reflection for ${authorName}`}
                              placeholder={`What makes sense about what ${authorName} is feeling or needing here...`}
                              className="w-full rounded-xl border border-[#E6E1D8] bg-white px-3.5 py-2.5 text-sm text-[#1E242B]"
                            />
                            <button
                              type="button"
                              disabled={
                                empathySubmittingId === turn.id ||
                                !(empathyDrafts[turn.id] ?? '').trim()
                              }
                              onClick={() => handleVerifyEmpathy(turn)}
                              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A6B5D] text-white text-xs font-medium hover:bg-[#385347] disabled:opacity-50 whitespace-nowrap"
                            >
                              {empathySubmittingId === turn.id
                                ? 'Checking Good-Faith Empathy...'
                                : 'Submit Empathy Reflection'}
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}

                  {/* STAGE D: INLINE PRIVATE REPLY COACH DRAWER */}
                  <div className="bg-white border border-[#E6E1D8] rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-[#1E242B] font-sans">
                          Continue the Conversation
                        </h3>
                        <p className="text-xs text-[#55606B]">
                          Draft privately with your coach before posting a turn to
                          the shared thread.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyDrawerOpen((o) => !o)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#334155] text-white text-xs font-medium hover:bg-[#1E293B] inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {replyDrawerOpen
                            ? 'Close Private Reply Coach'
                            : 'Coach & Soften My Reply Privately'}
                        </span>
                      </button>
                    </div>

                    {replyDrawerOpen && (
                      <div className="bg-[#EEF2F7] border border-[#CBD5E1] rounded-xl p-4 space-y-4">
                        <PrivateVaultSignpost compact />
                        <div className="flex items-center justify-between gap-4 text-xs">
                          <label
                            htmlFor="reply-heat"
                            className="font-medium text-[#334155]"
                          >
                            Current Heat Level
                          </label>
                          <span className="font-mono tabular-nums text-[#334155]">
                            {replyArousal}/10
                          </span>
                        </div>
                        <input
                          id="reply-heat"
                          type="range"
                          min={1}
                          max={10}
                          value={replyArousal}
                          onChange={(e) => setReplyArousal(Number(e.target.value))}
                          className="w-full accent-[#334155]"
                        />
                        <textarea
                          rows={3}
                          value={replyRawVent}
                          onChange={(e) => setReplyRawVent(e.target.value)}
                          aria-label="Private raw reply draft"
                          placeholder="Type what you honestly want to say—even if it feels reactive. Your coach will help soften it privately..."
                          className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#1E242B]"
                        />

                        {replyError && (
                          <p className="text-xs text-[#8C3B3B]" role="alert">
                            {replyError}
                          </p>
                        )}

                        <button
                          type="button"
                          disabled={replyCoachLoading || !replyRawVent.trim()}
                          onClick={handleCoachMidThreadReply}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#334155] text-white text-xs font-medium hover:bg-[#1E293B] disabled:opacity-50"
                        >
                          {replyCoachLoading
                            ? 'Coaching & Softening...'
                            : 'Coach & Soften Privately'}
                        </button>

                        {replyCoachResult && (
                          <div className="space-y-3 pt-3 border-t border-[#CBD5E1]">
                            <p className="text-xs text-[#334155] leading-relaxed">
                              <strong>Private Coach: </strong>
                              {replyCoachResult.coachReply}
                            </p>

                            {replyCoachResult.pushback && (
                              <div className="bg-[#FDF5E8] border border-[#EBD4B0] rounded-lg p-3 text-xs space-y-1">
                                <p className="font-semibold text-[#9A5B13]">
                                  Gentle Private Check-In (
                                  {replyCoachResult.pushback.triggeredTraitTitle})
                                </p>
                                <p className="text-[#1E242B]">
                                  {replyCoachResult.pushback.socraticQuestion}
                                </p>
                              </div>
                            )}

                            <div className="bg-white border border-[#C8D9CF] rounded-xl p-3.5 space-y-2.5">
                              <PreviewSignpost
                                partnerName={partner?.displayName}
                                compact
                              />
                              <textarea
                                rows={2}
                                value={replyCoachResult.softened}
                                onChange={(e) =>
                                  setReplyCoachResult({
                                    ...replyCoachResult,
                                    softened: e.target.value,
                                  })
                                }
                                aria-label="Editable softened reply preview"
                                className="w-full rounded-lg border border-[#E6E1D8] bg-[#FAF8F5] px-3 py-2 text-sm text-[#1E242B]"
                              />
                              <button
                                type="button"
                                onClick={handlePostApprovedReply}
                                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A6B5D] text-white text-xs font-medium hover:bg-[#385347]"
                              >
                                Approve & Post to Shared Thread
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </section>

                {/* STAGE E: SOLUTIONS / IBCT ACCEPTANCE WORKSPACE & FLEXIBLE CLOSURE */}
                <section className="bg-white border border-[#C8D9CF] rounded-2xl p-6 space-y-6">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#385347]">
                      Stage E ·{' '}
                      {activeThread.isPerpetualIbctMode
                        ? 'IBCT Acceptance & 7-Day Micro-Experiment Playbook'
                        : 'Collaborative Compromise & Flexible Closure'}
                    </p>
                    <h3 className="text-2xl font-medium text-[#1E242B]">
                      {solutionsUnlocked
                        ? activeThread.isPerpetualIbctMode
                          ? 'Workable Rhythms & Unified Detachment'
                          : 'Next Steps & Flexible Closure'
                        : 'Locked Behind Mutual Empathy Gate'}
                    </h3>
                  </div>

                  {!solutionsUnlocked ? (
                    <p className="text-sm text-[#55606B] leading-relaxed">
                      Solutions stay paused until both partners complete their
                      good-faith empathy reflection on non-flagged turns (
                      {unverifiedPartnerTurns.length > 0
                        ? `waiting on your reflection above`
                        : `waiting on ${partner?.displayName ?? 'partner'}'s reflection`}
                      ). Feeling understood first makes compromises stick.
                    </p>
                  ) : (
                    <>
                      {/* Suggested Paths */}
                      {activeInsight && activeInsight.suggestedPaths.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {activeInsight.suggestedPaths.map((path) => (
                            <div
                              key={path.id}
                              className="bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl p-4 space-y-2.5"
                            >
                              <p className="text-xs text-[#385347] font-medium">
                                {path.durationLabel}
                              </p>
                              <h4 className="text-base font-semibold text-[#1E242B] font-sans">
                                {path.title}
                              </h4>
                              <p className="text-xs text-[#55606B] leading-relaxed">
                                {path.description}
                              </p>
                              <div className="pt-2 border-t border-[#E6E1D8] space-y-1.5 text-xs text-[#1E242B]">
                                <p>
                                  <strong>{partnerAName}: </strong>
                                  {path.partnerAStep}
                                </p>
                                <p>
                                  <strong>{partnerBName}: </strong>
                                  {path.partnerBStep}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setClosureTakeaway(
                                    `${path.title}: ${path.partnerAStep} / ${path.partnerBStep}`
                                  )
                                }
                                className="text-xs font-medium text-[#4A6B5D] hover:underline"
                              >
                                Adopt into our agreement
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Existing Closure Artifact (Async Experiment or 5-Min Face-to-Face Script) */}
                      {activeThread.closureArtifact && (
                        <div className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-xl p-5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[#385347]">
                              {activeThread.closureArtifact.headline}
                            </p>
                            {activeThread.followupDueAt && (
                              <span className="text-xs font-mono text-[#385347]">
                                48-Hour Check-In Scheduled
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-[#1E242B]">
                            {activeThread.closureArtifact.agreedTakeaway}
                          </p>

                          {activeThread.closureArtifact.faceToFaceScript && (
                            <div className="bg-white border border-[#C8D9CF] rounded-xl p-4 space-y-2.5 text-sm text-[#1E242B]">
                              <p className="text-xs font-semibold text-[#385347]">
                                Tailored 5-Minute Face-to-Face Conversation Script
                              </p>
                              <p>
                                <strong>Setting the tone: </strong>
                                {
                                  activeThread.closureArtifact.faceToFaceScript
                                    .settingTheTone
                                }
                              </p>
                              <p>
                                <strong>{partnerAName} opens: </strong>“
                                {
                                  activeThread.closureArtifact.faceToFaceScript
                                    .partnerAOpeningPrompt
                                }
                                ”
                              </p>
                              <p>
                                <strong>{partnerBName} listens: </strong>
                                {
                                  activeThread.closureArtifact.faceToFaceScript
                                    .partnerBListeningPrompt
                                }
                              </p>
                              <p>
                                <strong>{partnerBName} shares: </strong>“
                                {
                                  activeThread.closureArtifact.faceToFaceScript
                                    .partnerBOpeningPrompt
                                }
                                ”
                              </p>
                              <p>
                                <strong>Repair phrase if heated: </strong>“
                                {
                                  activeThread.closureArtifact.faceToFaceScript
                                    .repairPhraseIfHeated
                                }
                                ”
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Flexible Closure Actions */}
                      <div className="pt-4 border-t border-[#E6E1D8] space-y-3">
                        <label
                          htmlFor="closure-takeaway"
                          className="block text-xs font-semibold text-[#385347]"
                        >
                          Flexible Closure — Co-Sign an Async 7-Day Micro-Experiment
                          or Bridge to a 5-Minute In-Person Talk
                        </label>
                        <textarea
                          id="closure-takeaway"
                          rows={2}
                          value={closureTakeaway}
                          onChange={(e) => setClosureTakeaway(e.target.value)}
                          placeholder="Write your clear takeaway or 7-day experiment to co-sign (triggers an automatic 48-hour check-in)..."
                          className="w-full rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1E242B]"
                        />
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            disabled={closureSaving || !closureTakeaway.trim()}
                            onClick={handleAsyncClosure}
                            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] disabled:opacity-50 whitespace-nowrap"
                          >
                            Resolve Asynchronously (48h Check-In)
                          </button>
                          <button
                            type="button"
                            disabled={closureSaving}
                            onClick={handleGenerateFaceToFaceBridge}
                            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#C8D9CF] bg-[#EEF4F0] text-[#385347] text-sm font-medium hover:bg-[#E1ECE5] disabled:opacity-50 whitespace-nowrap"
                          >
                            {closureSaving
                              ? 'Generating Script...'
                              : 'Bridge to 5-Min Real-Life Talk'}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </section>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
