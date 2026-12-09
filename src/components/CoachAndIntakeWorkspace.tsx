import { useState } from 'react';
import {
  Check,
  Copy,
  Lightbulb,
  Link2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  findTriggeredOverriddenTraits,
  getDirectnessLabel,
} from '../lib/clinicalRules';
import { useVoiceCapture } from '../hooks/useVoiceCapture';
import {
  callPrivateCoachPipeline,
  callVoiceIntakePipeline,
} from '../services/aiClient';
import type { ScopedViewerSnapshot } from '../storage/StorageRepository';
import type {
  PrivateChatMessage,
  PrivateVaultItem,
  SharedManualCard,
} from '../types/attune';
import { PrivateVaultSignpost } from './PrivacySignpost';

interface CoachAndIntakeWorkspaceProps {
  snapshot: ScopedViewerSnapshot;
  onAppendChat: (msg: PrivateChatMessage) => Promise<void>;
  onUpsertVaultItem: (item: PrivateVaultItem) => Promise<void>;
  onUpsertManualCard: (card: SharedManualCard) => Promise<void>;
  onUpdateDirectness: (level: number) => Promise<void>;
  onMarkIntakeCompleted: () => Promise<void>;
  onJoinOrCreateCouple: (displayName: string, inviteCode: string) => Promise<void>;
  onGenerateNewInviteCode?: () => Promise<void>;
}

type SubView = 'coach' | 'intake' | 'linking';

export function CoachAndIntakeWorkspace({
  snapshot,
  onAppendChat,
  onUpsertVaultItem,
  onUpsertManualCard,
  onUpdateDirectness,
  onMarkIntakeCompleted,
  onJoinOrCreateCouple,
  onGenerateNewInviteCode,
}: CoachAndIntakeWorkspaceProps) {
  const {
    viewer,
    partner,
    coupleLink,
    ownVaultItems,
    ownOverriddenTraits,
    visibleSharedTurns,
    ownPrivateChats,
  } = snapshot;

  const [subView, setSubView] = useState<SubView>(
    viewer.intakeCompleted ? 'coach' : 'intake'
  );

  // Private Coach State
  const [coachInput, setCoachInput] = useState('');
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [latestSoftenedDraft, setLatestSoftenedDraft] = useState<string | null>(
    null
  );

  // Voice Intake State
  const [intakeInput, setIntakeInput] = useState('');
  const [intakeLoading, setIntakeLoading] = useState(false);
  const [intakeError, setIntakeError] = useState<string | null>(null);
  const [extractedBanner, setExtractedBanner] = useState<string | null>(null);
  const [safetyNote, setSafetyNote] = useState<string | null>(null);

  // Couple Linking State
  const [joinName, setJoinName] = useState(viewer.displayName);
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [linkStatusMsg, setLinkStatusMsg] = useState<string | null>(null);
  const [linkErrorMsg, setLinkErrorMsg] = useState<string | null>(null);
  const [linkingBusy, setLinkingBusy] = useState(false);

  const voice = useVoiceCapture();

  const coachMessages = ownPrivateChats.filter((m) => m.channel === 'COACH');
  const intakeMessages = ownPrivateChats.filter((m) => m.channel === 'INTAKE');
  const intakeUserTurns = intakeMessages.filter((m) => m.role === 'user').length;

  async function handleSendCoachMessage(
    overrideText?: string,
    mode: 'GENERAL_COACH' | 'SOFTEN_REPLY' = 'GENERAL_COACH'
  ) {
    const text = (overrideText ?? coachInput).trim();
    if (!text) return;

    setCoachError(null);
    setCoachLoading(true);
    setCoachInput('');

    await onAppendChat({
      id: `chat_u_${Date.now()}`,
      ownerId: viewer.id,
      channel: 'COACH',
      role: 'user',
      modality: 'TEXT',
      text,
      createdAt: new Date().toISOString(),
    });

    // Check Pedagogical Pushback against silently logged overridden traits
    const triggered = findTriggeredOverriddenTraits(text, ownOverriddenTraits);

    try {
      const approvedSharedContext = visibleSharedTurns
        .filter((t) => Boolean(t.authorApprovedAt))
        .slice(-6)
        .map((t) => ({
          authorLabel:
            t.authorId === viewer.id
              ? viewer.displayName
              : partner?.displayName ?? 'Partner',
          summary: t.layeredSummary,
        }));

      const res = await callPrivateCoachPipeline({
        currentUser: viewer,
        ownVaultItems,
        ownOverriddenTraits,
        approvedSharedContext,
        recentPrivateMessages: coachMessages.map((m) => ({
          role: m.role,
          text: m.text,
        })),
        userMessage: text,
        mode,
        triggeredOverriddenTrait: triggered[0] ?? null,
      });

      if (res.suggestedSoftenedReply) {
        setLatestSoftenedDraft(res.suggestedSoftenedReply);
      }

      await onAppendChat({
        id: `chat_a_${Date.now()}`,
        ownerId: viewer.id,
        channel: 'COACH',
        role: 'assistant',
        text: res.coachReply,
        pedagogicalPushback: res.pedagogicalPushback,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      setCoachError(
        err instanceof Error ? err.message : 'Unable to reach Private Coach.'
      );
    } finally {
      setCoachLoading(false);
    }
  }

  async function submitIntakeTurn(params: {
    text?: string;
    audioBase64?: string;
    audioMimeType?: string;
    modality: 'VOICE' | 'TEXT';
  }) {
    setIntakeError(null);
    setIntakeLoading(true);
    setExtractedBanner(null);

    try {
      const res = await callVoiceIntakePipeline({
        userName: viewer.displayName,
        currentDirectness: viewer.coachingDirectness,
        transcript: intakeMessages.map((m) => ({ role: m.role, text: m.text })),
        latestUserText: params.text,
        audioBase64: params.audioBase64,
        audioMimeType: params.audioMimeType,
      });

      const userDisplayedText =
        res.transcribedUserUtterance?.trim() ||
        params.text?.trim() ||
        '(Spoken voice response)';

      await onAppendChat({
        id: `intake_u_${Date.now()}`,
        ownerId: viewer.id,
        channel: 'INTAKE',
        role: 'user',
        modality: params.modality,
        text: userDisplayedText,
        createdAt: new Date().toISOString(),
      });

      await onAppendChat({
        id: `intake_a_${Date.now() + 1}`,
        ownerId: viewer.id,
        channel: 'INTAKE',
        role: 'assistant',
        text: res.spokenReply,
        createdAt: new Date().toISOString(),
      });

      // Persist incremental profile traits directly into Tier 1 Private Vault
      for (const trait of res.extractedTraits) {
        await onUpsertVaultItem({
          id: `vault_intake_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ownerId: viewer.id,
          category: trait.category,
          title: trait.title,
          content: trait.content,
          confidenceWeight: Math.max(0.5, Math.min(0.95, trait.confidenceWeight || 0.8)),
          lastReinforcedAt: new Date().toISOString(),
          deletedByUser: false,
        });
      }

      // Save suggested manual card as an UNAPPROVED draft so user retains sign-off control
      if (res.suggestedManualCard) {
        await onUpsertManualCard({
          id: `manual_intake_${Date.now()}`,
          ownerId: viewer.id,
          coupleId: coupleLink?.status === 'ACTIVE' ? coupleLink.id : null,
          cardType: res.suggestedManualCard.cardType,
          title: res.suggestedManualCard.title,
          body: res.suggestedManualCard.body,
          approvedByOwner: false,
        });
      }

      if (
        res.suggestedDirectness >= 1 &&
        res.suggestedDirectness <= 5 &&
        res.suggestedDirectness !== viewer.coachingDirectness
      ) {
        await onUpdateDirectness(res.suggestedDirectness);
      }

      if (res.extractedTraits.length > 0) {
        setExtractedBanner(
          `Added ${res.extractedTraits.length} private profile trait${
            res.extractedTraits.length > 1 ? 's' : ''
          } to your Tier 1 Vault${
            res.suggestedManualCard ? ' and saved 1 draft card for your review' : ''
          }.`
        );
      }
      if (res.safetyBaselineNote) {
        setSafetyNote(res.safetyBaselineNote);
      }
      if (res.intakeCompleted) {
        await onMarkIntakeCompleted();
      }

      // Speak reply naturally via speechSynthesis unless muted
      voice.speakText(res.spokenReply);
    } catch (err) {
      setIntakeError(
        err instanceof Error
          ? err.message
          : 'Could not process onboarding turn.'
      );
    } finally {
      setIntakeLoading(false);
    }
  }

  async function handleToggleVoiceRecording() {
    if (voice.isRecording) {
      const payload = await voice.stopRecording();
      if (payload && (payload.base64 || payload.transcript)) {
        await submitIntakeTurn({
          text: payload.transcript || undefined,
          audioBase64: payload.base64 || undefined,
          audioMimeType: payload.mimeType,
          modality: 'VOICE',
        });
      }
    } else {
      await voice.startRecording();
    }
  }

  async function handleCopyInviteCode() {
    const code = coupleLink?.inviteCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      setCopiedCode(false);
    }
  }

  async function handleQuickLinkSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setLinkErrorMsg(null);
    setLinkStatusMsg(null);
    setLinkingBusy(true);
    try {
      await onJoinOrCreateCouple(
        joinName.trim() || viewer.displayName,
        joinCode.trim().toUpperCase()
      );
      setLinkStatusMsg(
        `Couple invite code ${joinCode.trim().toUpperCase()} linked! Shared threads and rituals now sync live while your private vaults remain air-gapped.`
      );
      setJoinCode('');
    } catch (err) {
      setLinkErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not link with that invite code. Please check the 6 characters and try again.'
      );
    } finally {
      setLinkingBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E6E1D8]">
        <div className="space-y-2">
          <PrivateVaultSignpost />
          <h1 className="text-3xl font-medium text-[#1E242B]">
            Private Coach & Voice Onboarding
          </h1>
          <p className="text-[15px] text-[#55606B] max-w-2xl">
            Calibrated to {getDirectnessLabel(viewer.coachingDirectness)}. Speak
            naturally or type at your own pace—every word here stays inside{' '}
            {viewer.displayName}’s confidential vault.
          </p>
        </div>

        {/* Clean Segmented Control */}
        <div
          className="inline-flex items-center gap-1 p-1 bg-[#F3EFE8] border border-[#E6E1D8] rounded-xl self-start md:self-auto"
          role="tablist"
          aria-label="Private coaching tools"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'coach'}
            onClick={() => setSubView('coach')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              subView === 'coach'
                ? 'bg-white text-[#1E242B] shadow-xs'
                : 'text-[#55606B] hover:text-[#1E242B]'
            }`}
          >
            1-on-1 Private Coach
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'intake'}
            onClick={() => setSubView('intake')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              subView === 'intake'
                ? 'bg-white text-[#1E242B] shadow-xs'
                : 'text-[#55606B] hover:text-[#1E242B]'
            }`}
          >
            Voice Intake ({Math.min(intakeUserTurns, 6)}/6)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'linking'}
            onClick={() => setSubView('linking')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              subView === 'linking'
                ? 'bg-white text-[#1E242B] shadow-xs'
                : 'text-[#55606B] hover:text-[#1E242B]'
            }`}
          >
            Couple Linking
          </button>
        </div>
      </header>

      {/* SUBVIEW 1: 1-ON-1 PRIVATE VAULT COACH */}
      {subView === 'coach' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 bg-[#EEF2F7] border border-[#CBD5E1] rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <PrivateVaultSignpost compact />
              <span className="text-xs font-mono text-[#334155] tabular-nums">
                Directness {viewer.coachingDirectness}/5
              </span>
            </div>

            <div className="space-y-4 max-h-[460px] overflow-y-auto pr-1">
              {coachMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`space-y-2 ${
                    msg.role === 'user' ? 'ml-auto max-w-[85%]' : 'max-w-[92%]'
                  }`}
                >
                  <div
                    className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#334155] text-white'
                        : 'bg-white border border-[#CBD5E1] text-[#1E242B]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  </div>

                  {/* Pedagogical Pushback Callout */}
                  {msg.pedagogicalPushback && (
                    <div className="bg-[#FDF5E8] border border-[#EBD4B0] rounded-xl p-4 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#9A5B13]">
                        <Lightbulb className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          Gentle Private Check-In · Pattern you previously archived (
                          {msg.pedagogicalPushback.triggeredTraitTitle})
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[#1E242B]">
                        {msg.pedagogicalPushback.socraticQuestion}
                      </p>
                      <p className="text-xs text-[#55606B] leading-relaxed">
                        <strong className="text-[#1E242B]">Micro-skill: </strong>
                        {msg.pedagogicalPushback.microSkillLesson}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {latestSoftenedDraft && (
              <div className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-xl p-4 space-y-1.5">
                <p className="text-xs font-semibold text-[#385347]">
                  Softened Startup Rehearsal Draft (Private until you choose to use it)
                </p>
                <p className="text-sm text-[#1E242B]">“{latestSoftenedDraft}”</p>
              </div>
            )}

            {coachError && (
              <p className="text-xs text-[#8C3B3B]" role="alert">
                {coachError}
              </p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendCoachMessage();
              }}
              className="space-y-3"
            >
              <label htmlFor="coach-textarea" className="sr-only">
                Message your private relationship coach
              </label>
              <textarea
                id="coach-textarea"
                rows={3}
                value={coachInput}
                onChange={(e) => setCoachInput(e.target.value)}
                placeholder="Vent freely, rehearse a softened startup, or test how a message might land..."
                className="w-full rounded-xl border border-[#CBD5E1] bg-white px-4 py-3 text-sm text-[#1E242B]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={coachLoading}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#334155] text-white text-sm font-medium hover:bg-[#1E293B] inline-flex items-center gap-2 disabled:opacity-60 whitespace-nowrap"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span>{coachLoading ? 'Coaching...' : 'Ask Private Coach'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={coachLoading || !coachInput.trim()}
                    onClick={() => handleSendCoachMessage(coachInput, 'SOFTEN_REPLY')}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-[#C8D9CF] bg-[#EEF4F0] text-[#385347] text-sm font-medium hover:bg-[#E1ECE5] disabled:opacity-50 whitespace-nowrap"
                  >
                    Soften This Draft
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Side Panel: Solo Rehearsal Starters & Pedagogical Pushback Demo */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="bg-white border border-[#E6E1D8] rounded-2xl p-5 space-y-3">
              <h2 className="text-lg font-medium text-[#1E242B]">
                Quick Private Rehearsals
              </h2>
              <p className="text-xs text-[#55606B]">
                Tap any prompt to practice solo—calibrated to your vault and
                directness setting.
              </p>
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={coachLoading}
                  onClick={() =>
                    handleSendCoachMessage(
                      'Help me write a softened Gottman startup about splitting weeknight dinner cleanup without sounding like I am keeping score.',
                      'SOFTEN_REPLY'
                    )
                  }
                  className="w-full text-left min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] hover:bg-[#EEF2F7] text-xs font-medium text-[#1E242B]"
                >
                  Rehearse a softened startup for chores
                </button>
                {ownOverriddenTraits.length > 0 && (
                  <button
                    type="button"
                    disabled={coachLoading}
                    onClick={() =>
                      handleSendCoachMessage(
                        `He went quiet after dinner so I texted five times asking "why won't you answer me right now?" — am I overreacting?`,
                        'GENERAL_COACH'
                      )
                    }
                    className="w-full text-left min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#EBD4B0] bg-[#FDF5E8] hover:bg-[#F9EBD3] text-xs font-medium text-[#9A5B13]"
                  >
                    Test Pedagogical Pushback (triggers archived blind spot privately)
                  </button>
                )}
              </div>
            </div>

            <div className="bg-white border border-[#E6E1D8] rounded-2xl p-5 space-y-3">
              <h2 className="text-lg font-medium text-[#1E242B]">
                Coaching Directness
              </h2>
              <p className="text-xs text-[#55606B]">
                Adjust how gentle or crisp your private coach sounds at any time.
              </p>
              <input
                type="range"
                min={1}
                max={5}
                value={viewer.coachingDirectness}
                onChange={(e) => onUpdateDirectness(Number(e.target.value))}
                aria-label="Adjust coaching directness"
                className="w-full accent-[#334155]"
              />
              <p className="text-xs font-mono text-[#334155]">
                {getDirectnessLabel(viewer.coachingDirectness)}
              </p>
            </div>
          </aside>
        </section>
      )}

      {/* SUBVIEW 2: VOICE-FIRST CONVERSATIONAL ONBOARDING */}
      {subView === 'intake' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 bg-[#EEF2F7] border border-[#CBD5E1] rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <PrivateVaultSignpost compact />
                <h2 className="text-xl font-medium text-[#1E242B]">
                  Voice-First Conversational Intake
                </h2>
              </div>

              <button
                type="button"
                onClick={voice.toggleMute}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#CBD5E1] bg-white text-xs font-medium text-[#1E242B] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {voice.isMuted ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Voice Playback Muted</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#4A6B5D]" aria-hidden="true" />
                    <span>Spoken Voice On</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
              {intakeMessages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[#334155] text-white ml-auto max-w-[85%]'
                      : 'bg-white border border-[#CBD5E1] text-[#1E242B] max-w-[92%]'
                  }`}
                >
                  {m.modality === 'VOICE' && (
                    <p className="text-[11px] opacity-75 mb-1">Spoken voice turn</p>
                  )}
                  <p>{m.text}</p>
                </div>
              ))}
            </div>

            {extractedBanner && (
              <div className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-xl px-4 py-2.5 text-xs font-medium text-[#385347] flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{extractedBanner}</span>
              </div>
            )}

            {voice.voiceError && (
              <p className="text-xs text-[#9A5B13]" role="status">
                {voice.voiceError}
              </p>
            )}
            {intakeError && (
              <p className="text-xs text-[#8C3B3B]" role="alert">
                {intakeError}
              </p>
            )}

            {/* Voice Recorder + Live Transcript + Seamless Text Fallback */}
            <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={intakeLoading}
                  onClick={handleToggleVoiceRecording}
                  className={`min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap ${
                    voice.isRecording
                      ? 'bg-[#8C3B3B] text-white hover:bg-[#732F2F]'
                      : 'bg-[#334155] text-white hover:bg-[#1E293B]'
                  }`}
                >
                  {voice.isRecording ? (
                    <>
                      <Square className="w-4 h-4" aria-hidden="true" />
                      <span>Stop & Send Voice Response</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" aria-hidden="true" />
                      <span>Speak Naturally</span>
                    </>
                  )}
                </button>
                <span className="text-xs text-[#55606B]">
                  {voice.isRecording
                    ? voice.liveTranscript || 'Listening... speak freely, then tap Stop.'
                    : 'Audio sends directly to Gemini multimodal intake, or type below.'}
                </span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!intakeInput.trim()) return;
                  const text = intakeInput.trim();
                  setIntakeInput('');
                  submitIntakeTurn({ text, modality: 'TEXT' });
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="text"
                  value={intakeInput}
                  onChange={(e) => setIntakeInput(e.target.value)}
                  aria-label="Type your onboarding response"
                  placeholder="Or type your answer here anytime..."
                  className="flex-1 min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#FAF8F5] px-3.5 text-sm text-[#1E242B]"
                />
                <button
                  type="submit"
                  disabled={intakeLoading || !intakeInput.trim()}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] disabled:opacity-50 whitespace-nowrap"
                >
                  {intakeLoading ? 'Listening...' : 'Send Reply'}
                </button>
              </form>
            </div>
          </div>

          <aside className="lg:col-span-4 bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-4">
            <h3 className="text-lg font-medium text-[#1E242B]">
              What this 5-to-7 turn intake covers
            </h3>
            <ul className="space-y-2.5 text-sm text-[#55606B]">
              <li>1. Stress reactions & attachment patterns under tension</li>
              <li>2. Conflict style (pursuing clarity vs. needing space)</li>
              <li>3. Core relationship values & strengths under stress</li>
              <li>4. How hard topics and repair attempts land best</li>
              <li>5. Preferred coaching directness (1 Gentle to 5 Candid)</li>
              <li>6. Private psychological-safety baseline check</li>
            </ul>
            {safetyNote && (
              <p className="text-xs text-[#334155] bg-[#EEF2F7] rounded-xl p-3">
                Private baseline note: {safetyNote}
              </p>
            )}
            <div className="pt-2 border-t border-[#E6E1D8] flex items-center justify-between text-xs text-[#55606B]">
              <span>Status</span>
              <span className="font-medium text-[#385347]">
                {viewer.intakeCompleted
                  ? 'Initial intake complete (can continue anytime)'
                  : `In progress · ${intakeUserTurns} turns`}
              </span>
            </div>
          </aside>
        </section>
      )}

      {/* SUBVIEW 3: SOLO-FIRST & 6-CHARACTER COUPLE LINKING */}
      {subView === 'linking' && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          <div className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-medium text-[#385347]">
              <Link2 className="w-4 h-4" aria-hidden="true" />
              <span>Frictionless 6-Character Couple Invite Code</span>
            </div>
            <h2 className="text-2xl font-medium text-[#1E242B]">
              Invite Your Partner When Ready
            </h2>
            <p className="text-sm text-[#55606B] leading-relaxed">
              Your partner never has to finish a long questionnaire first—they can
              enter this code and join an active thread immediately using voice or
              3-tap prompt chips.
            </p>

            <div className="bg-white border border-[#C8D9CF] rounded-xl p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[#55606B]">Your Couple Invite Code</p>
                <p className="font-mono text-2xl font-semibold tracking-widest text-[#1E242B]">
                  {coupleLink?.status === 'UNLINKED'
                    ? 'UNLINKED'
                    : coupleLink?.inviteCode ?? '------'}
                </p>
              </div>
              {coupleLink?.status === 'UNLINKED' && onGenerateNewInviteCode ? (
                <button
                  type="button"
                  onClick={onGenerateNewInviteCode}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] whitespace-nowrap"
                >
                  Generate Fresh Code
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!coupleLink?.inviteCode}
                  onClick={handleCopyInviteCode}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#C8D9CF] bg-[#EEF4F0] text-sm font-medium text-[#385347] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>Copy Code</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <p className="text-xs text-[#55606B]">
              Current status:{' '}
              <strong className="text-[#1E242B]">
                {coupleLink?.status === 'ACTIVE' && partner
                  ? `Linked live with ${partner.displayName}`
                  : coupleLink?.status === 'UNLINKED'
                    ? 'Unlinked (Solo Mode)'
                    : 'Solo-First Mode (Share this code with your partner when ready)'}
              </strong>
            </p>
          </div>

          <div className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-4">
            <h2 className="text-2xl font-medium text-[#1E242B]">
              Quick-Join with an Invite Code
            </h2>
            <p className="text-sm text-[#55606B]">
              Have a 6-character code from your partner? Enter it below to link your
              independent account into the shared couple space.
            </p>

            <form onSubmit={handleQuickLinkSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="join-name"
                  className="text-xs font-medium text-[#55606B]"
                >
                  Your Display Name
                </label>
                <input
                  id="join-name"
                  type="text"
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder={viewer.displayName}
                  className="w-full min-h-[44px] rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] px-3.5 text-sm text-[#1E242B]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="join-code"
                  className="text-xs font-medium text-[#55606B]"
                >
                  6-Character Invite Code
                </label>
                <input
                  id="join-code"
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) =>
                    setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }
                  placeholder="Enter partner's 6-char code"
                  className="w-full min-h-[44px] rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] px-3.5 font-mono uppercase tracking-widest text-base text-[#1E242B]"
                />
              </div>

              {linkErrorMsg && (
                <p className="text-xs font-medium text-[#8C3B3B]" role="alert">
                  {linkErrorMsg}
                </p>
              )}

              {linkStatusMsg && (
                <p className="text-xs font-medium text-[#385347]" role="status">
                  {linkStatusMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={linkingBusy || joinCode.trim().length !== 6}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] disabled:opacity-50 whitespace-nowrap"
              >
                {linkingBusy ? 'Linking Accounts...' : 'Link Accounts'}
              </button>
            </form>
          </div>
        </section>
      )}
    </div>
  );
}
