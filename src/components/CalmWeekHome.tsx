import { useState } from 'react';
import {
  ArrowRight,
  Heart,
  MessageCircle,
  Sparkles,
  Sun,
  UserPlus,
} from 'lucide-react';
import type { ScopedViewerSnapshot } from '../storage/StorageRepository';
import type {
  AppreciationPayload,
  CuriosityPayload,
  PositiveRitual,
  PulsePayload,
  WorkspaceTab,
} from '../types/attune';
import { callRitualAssistant } from '../services/aiClient';
import { PrivateVaultSignpost, SharedSpaceSignpost } from './PrivacySignpost';

interface CalmWeekHomeProps {
  snapshot: ScopedViewerSnapshot;
  onSaveRitual: (ritual: PositiveRitual) => Promise<void>;
  onAnswerMicroCheckIn: (checkInId: string, answer: string) => Promise<void>;
  onNavigate: (tab: WorkspaceTab, threadId?: string) => void;
}

export function CalmWeekHome({
  snapshot,
  onSaveRitual,
  onAnswerMicroCheckIn,
  onNavigate,
}: CalmWeekHomeProps) {
  const { viewer, partner, coupleLink, threads, positiveRituals, ownMicroCheckIns } =
    snapshot;

  // Weekly 3-Minute Pulse State
  const [connectionScore, setConnectionScore] = useState(4);
  const [externalStressLoad, setExternalStressLoad] = useState(3);
  const [feltAppreciatedScore, setFeltAppreciatedScore] = useState(4);
  const [pulseReflection, setPulseReflection] = useState('');
  const [pulseSaving, setPulseSaving] = useState(false);
  const [pulseError, setPulseError] = useState<string | null>(null);

  // Appreciation Wall State
  const [rawAppreciation, setRawAppreciation] = useState('');
  const [polishedPreview, setPolishedPreview] = useState<string | null>(null);
  const [specificMoment, setSpecificMoment] = useState('');
  const [appLoading, setAppLoading] = useState(false);
  const [appError, setAppError] = useState<string | null>(null);

  // Curiosity Cards State
  const [curiosityLoading, setCuriosityLoading] = useState(false);
  const [curiosityError, setCuriosityError] = useState<string | null>(null);
  const [activeCuriosityAnswer, setActiveCuriosityAnswer] = useState<
    Record<string, string>
  >({});

  const pulses = positiveRituals.filter((r) => r.ritualType === 'PULSE');
  const appreciations = positiveRituals.filter(
    (r) => r.ritualType === 'APPRECIATION'
  );
  const curiosities = positiveRituals.filter((r) => r.ritualType === 'CURIOSITY');
  const openMicroCheckIn = ownMicroCheckIns.find((m) => !m.selectedAnswer);
  const activeThreads = threads.filter(
    (t) => t.status !== 'RESOLVED_ASYNC' && t.status !== 'BRIDGED_OFFLINE'
  );

  const userNameMap: Record<string, string> = {
    [viewer.id]: viewer.displayName,
    ...(partner ? { [partner.id]: partner.displayName } : {}),
  };

  async function handleSubmitPulse(e: React.FormEvent) {
    e.preventDefault();
    if (!pulseReflection.trim()) {
      setPulseError('Add a quick sentence about how your week feels before saving.');
      return;
    }
    setPulseError(null);
    setPulseSaving(true);
    let alignmentSummary: string | undefined;
    try {
      const aiRes = await callRitualAssistant({
        action: 'SUMMARIZE_PULSE',
        pulseScores: {
          connectionScore,
          externalStressLoad,
          feltAppreciatedScore,
          reflectionText: pulseReflection.trim(),
        },
      });
      alignmentSummary = aiRes.alignmentSummary;
    } catch (err) {
      setPulseError(
        err instanceof Error
          ? `Saved locally — AI alignment note unavailable: ${err.message}`
          : 'Saved locally without AI summary.'
      );
    }

    await onSaveRitual({
      id: `ritual_pulse_${Date.now()}`,
      coupleId: coupleLink?.status === 'ACTIVE' ? coupleLink.id : null,
      authorId: viewer.id,
      ritualType: 'PULSE',
      payload: {
        connectionScore,
        externalStressLoad,
        feltAppreciatedScore,
        reflectionText: pulseReflection.trim(),
        alignmentSummary,
      } satisfies PulsePayload,
      sharedWithPartner: true,
      createdAt: new Date().toISOString(),
    });
    setPulseReflection('');
    setPulseSaving(false);
  }

  async function handlePolishAppreciation() {
    if (!rawAppreciation.trim()) {
      setAppError('Write a brief moment you noticed first.');
      return;
    }
    setAppError(null);
    setAppLoading(true);
    try {
      const res = await callRitualAssistant({
        action: 'POLISH_APPRECIATION',
        rawNote: rawAppreciation.trim(),
      });
      setPolishedPreview(res.polishedNote ?? rawAppreciation.trim());
      setSpecificMoment(res.specificMoment ?? 'Recent moment');
    } catch (err) {
      setAppError(
        err instanceof Error
          ? err.message
          : 'Could not reach AI polish right now. You can still post your note directly.'
      );
    } finally {
      setAppLoading(false);
    }
  }

  async function handlePostAppreciation(e: React.FormEvent) {
    e.preventDefault();
    if (!rawAppreciation.trim()) {
      setAppError('Share one specific thing you appreciated.');
      return;
    }
    setAppError(null);
    await onSaveRitual({
      id: `ritual_app_${Date.now()}`,
      coupleId: coupleLink?.status === 'ACTIVE' ? coupleLink.id : null,
      authorId: viewer.id,
      ritualType: 'APPRECIATION',
      payload: {
        rawNote: rawAppreciation.trim(),
        polishedNote: polishedPreview?.trim() || rawAppreciation.trim(),
        specificMoment: specificMoment.trim() || 'Everyday care',
      } satisfies AppreciationPayload,
      sharedWithPartner: true,
      createdAt: new Date().toISOString(),
    });
    setRawAppreciation('');
    setPolishedPreview(null);
    setSpecificMoment('');
  }

  async function handleGenerateCuriosityCard() {
    setCuriosityError(null);
    setCuriosityLoading(true);
    try {
      const approvedCards = [
        ...snapshot.ownManualCards.filter((c) => c.approvedByOwner),
        ...snapshot.partnerApprovedManualCards,
      ].map((c) => ({
        ownerName: userNameMap[c.ownerId] ?? 'Partner',
        title: c.title,
        body: c.body,
      }));
      const res = await callRitualAssistant({
        action: 'GENERATE_CURIOSITY',
        approvedManualCards: approvedCards,
      });
      await onSaveRitual({
        id: `ritual_cur_${Date.now()}`,
        coupleId: coupleLink?.status === 'ACTIVE' ? coupleLink.id : null,
        authorId: viewer.id,
        ritualType: 'CURIOSITY',
        payload: {
          theme: res.curiosityTheme || 'Shared Meaning',
          prompt:
            res.curiosityPrompt ||
            'What is one small routine this month that quietly made life feel easier for you?',
        } satisfies CuriosityPayload,
        sharedWithPartner: true,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      setCuriosityError(
        err instanceof Error ? err.message : 'Unable to generate a new curiosity card.'
      );
    } finally {
      setCuriosityLoading(false);
    }
  }

  async function handleSaveCuriosityAnswer(ritual: PositiveRitual) {
    const answerText = (activeCuriosityAnswer[ritual.id] ?? '').trim();
    if (!answerText) return;
    const payload = ritual.payload as CuriosityPayload;
    const isPartnerA = coupleLink ? coupleLink.partnerAId === viewer.id : true;
    await onSaveRitual({
      ...ritual,
      payload: {
        ...payload,
        ...(isPartnerA
          ? { partnerAResponse: answerText }
          : { partnerBResponse: answerText }),
      },
    });
    setActiveCuriosityAnswer((prev) => ({ ...prev, [ritual.id]: '' }));
  }

  return (
    <div className="space-y-10">
      {/* Calm Editorial Welcome & Status Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#E6E1D8]">
        <div className="space-y-3 max-w-2xl">
          <SharedSpaceSignpost partnerName={partner?.displayName} />
          <h1 className="text-3xl sm:text-4xl font-medium tracking-tight text-[#1E242B]">
            {new Date().getHours() < 12
              ? 'Good morning'
              : new Date().getHours() < 17
                ? 'Good afternoon'
                : 'Good evening'}
            , {viewer.displayName}.
          </h1>
          <p className="text-[15px] leading-relaxed text-[#55606B]">
            Attune is built for calm weeks as much as hard ones. Keep fondness warm
            through small daily rituals, rehearse a tough conversation privately, or
            pick up an active mediated thread at your own pace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('mediation')}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] inline-flex items-center gap-2 whitespace-nowrap"
          >
            <span>Open Mediation Workspace</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('coach')}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#CBD5E1] bg-[#EEF2F7] text-[#334155] text-sm font-medium hover:bg-[#E2E8F0] whitespace-nowrap"
          >
            Private 1-on-1 Coach
          </button>
        </div>
      </section>

      {/* Optional Solo Invite Banner or Active Threads Strip */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Active Threads & Micro-Check-In */}
        <div className="lg:col-span-5 space-y-6">
          {/* Progressive Micro-Check-In (Private) */}
          {openMicroCheckIn && (
            <div className="bg-white border border-[#CBD5E1] rounded-2xl p-6 space-y-4">
              <PrivateVaultSignpost compact />
              <div className="space-y-1">
                <p className="text-xs text-[#55606B]">
                  10-second profile check-in · Keeps your coaching calibrated
                </p>
                <h2 className="text-lg font-medium text-[#1E242B]">
                  {openMicroCheckIn.question}
                </h2>
              </div>
              <div className="space-y-2">
                {openMicroCheckIn.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => onAnswerMicroCheckIn(openMicroCheckIn.id, opt)}
                    className="w-full text-left min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] hover:bg-[#EEF2F7] hover:border-[#CBD5E1] text-sm text-[#1E242B] transition-colors"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Active Mediation Threads Quick Access */}
          <div className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-medium text-[#1E242B]">
                  Active Conversations
                </h2>
                <p className="text-xs text-[#55606B] mt-0.5 tabular-nums">
                  {activeThreads.length} open · {threads.length} total threads
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('mediation')}
                className="text-sm font-medium text-[#4A6B5D] hover:underline whitespace-nowrap"
              >
                View all
              </button>
            </div>

            {activeThreads.length === 0 ? (
              <div className="py-6 text-sm text-[#55606B] space-y-3">
                <p>No active conflict threads right now—enjoy the calm week.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('mediation')}
                  className="text-sm font-medium text-[#4A6B5D] hover:underline"
                >
                  Start a private rehearsal or new conversation
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#E6E1D8]">
                {activeThreads.slice(0, 4).map((thread) => (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => onNavigate('mediation', thread.id)}
                    className="w-full text-left py-3.5 first:pt-1 last:pb-1 group flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-semibold text-[#1E242B] group-hover:text-[#4A6B5D] truncate">
                        {thread.title}
                      </p>
                      <p className="text-xs text-[#55606B]">
                        {thread.status === 'PAUSED_INDIVIDUAL'
                          ? 'Paused for individual reflection'
                          : thread.isPerpetualIbctMode
                            ? 'IBCT Ongoing Dynamic · Active Dialogue'
                            : thread.status === 'EMPATHY_GATE'
                              ? 'Mutual Empathy Gate'
                              : 'Active Mediation'}
                      </p>
                    </div>
                    <ArrowRight
                      className="w-4 h-4 text-[#55606B] group-hover:text-[#4A6B5D] shrink-0 mt-1"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Solo-First Couple Linking Status */}
          <div className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-[#385347]">
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              <span>
                {partner
                  ? `Linked with ${partner.displayName}`
                  : 'Solo-First Mode · Invite Anytime'}
              </span>
            </div>
            <p className="text-sm text-[#1E242B]">
              {partner
                ? `Your independent accounts are connected via invite code `
                : `You can use every private coaching and conflict rehearsal tool solo. When your partner is ready, share code `}
              <span className="font-mono font-semibold text-[#385347]">
                {coupleLink?.inviteCode ?? 'ATN482'}
              </span>
              {partner
                ? '. Your private vault remains strictly locked.'
                : ' so they can join directly into a thread.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('coach')}
              className="text-sm font-medium text-[#385347] hover:underline"
            >
              Manage linking or voice onboarding
            </button>
          </div>
        </div>

        {/* Right: Calm-Week Rituals (Weekly Pulse + Appreciation Wall + Curiosity Cards) */}
        <div className="lg:col-span-7 space-y-8">
          {/* 1. Weekly 3-Minute Pulse Check-In */}
          <div className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-medium text-[#4A6B5D]">
                  <Sun className="w-4 h-4" aria-hidden="true" />
                  <span>Calm-Week Ritual · Shared Check-In</span>
                </div>
                <h2 className="text-xl font-medium text-[#1E242B]">
                  Weekly 3-Minute Pulse Check-In
                </h2>
              </div>
              <span className="text-xs text-[#55606B] tabular-nums">
                {pulses.length} logged
              </span>
            </div>

            <form onSubmit={handleSubmitPulse} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="space-y-1.5 block">
                  <span className="flex justify-between text-xs font-medium text-[#1E242B]">
                    <span>Connection</span>
                    <span className="font-mono tabular-nums text-[#4A6B5D]">
                      {connectionScore}/5
                    </span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={connectionScore}
                    onChange={(e) => setConnectionScore(Number(e.target.value))}
                    className="w-full accent-[#4A6B5D]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="flex justify-between text-xs font-medium text-[#1E242B]">
                    <span>External Stress</span>
                    <span className="font-mono tabular-nums text-[#334155]">
                      {externalStressLoad}/5
                    </span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={externalStressLoad}
                    onChange={(e) => setExternalStressLoad(Number(e.target.value))}
                    className="w-full accent-[#334155]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="flex justify-between text-xs font-medium text-[#1E242B]">
                    <span>Felt Appreciated</span>
                    <span className="font-mono tabular-nums text-[#4A6B5D]">
                      {feltAppreciatedScore}/5
                    </span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={feltAppreciatedScore}
                    onChange={(e) => setFeltAppreciatedScore(Number(e.target.value))}
                    className="w-full accent-[#4A6B5D]"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="pulse-reflection"
                  className="text-xs font-medium text-[#55606B]"
                >
                  One sentence on what is shaping your energy this week
                </label>
                <textarea
                  id="pulse-reflection"
                  rows={2}
                  value={pulseReflection}
                  onChange={(e) => setPulseReflection(e.target.value)}
                  placeholder="e.g., Work deadlines felt heavy, and our quiet walk Wednesday helped me breathe..."
                  className="w-full rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1E242B] placeholder:text-[#55606B]/70"
                />
              </div>

              {pulseError && (
                <p className="text-xs text-[#9A5B13]" role="alert">
                  {pulseError}
                </p>
              )}

              <button
                type="submit"
                disabled={pulseSaving}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] disabled:opacity-60 whitespace-nowrap"
              >
                {pulseSaving
                  ? 'Saving & Generating Alignment Summary...'
                  : 'Share Weekly Pulse'}
              </button>
            </form>

            {pulses.length > 0 && (
              <div className="pt-4 border-t border-[#E6E1D8] space-y-3">
                {pulses.slice(0, 2).map((p) => {
                  const data = p.payload as PulsePayload;
                  return (
                    <div key={p.id} className="space-y-1 text-sm">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#55606B] tabular-nums">
                        <span className="font-semibold text-[#1E242B]">
                          {userNameMap[p.authorId] ?? 'Partner'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Connection {data.connectionScore}/5</span>
                        <span aria-hidden="true">·</span>
                        <span>External Stress {data.externalStressLoad}/5</span>
                        <span aria-hidden="true">·</span>
                        <span>Appreciated {data.feltAppreciatedScore}/5</span>
                      </div>
                      <p className="text-[#1E242B]">{data.reflectionText}</p>
                      {data.alignmentSummary && (
                        <p className="text-xs text-[#385347] bg-[#EEF4F0] rounded-lg px-3 py-2 mt-1">
                          {data.alignmentSummary}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Appreciation & Gratitude Wall */}
          <div className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-[#4A6B5D]">
                <Heart className="w-4 h-4" aria-hidden="true" />
                <span>Gottman Fondness & Admiration</span>
              </div>
              <h2 className="text-xl font-medium text-[#1E242B]">
                Appreciation & Gratitude Wall
              </h2>
            </div>

            <form onSubmit={handlePostAppreciation} className="space-y-3">
              <label
                htmlFor="appreciation-note"
                className="block text-xs font-medium text-[#55606B]"
              >
                Capture one specific small thing your partner did right recently
              </label>
              <textarea
                id="appreciation-note"
                rows={2}
                value={rawAppreciation}
                onChange={(e) => setRawAppreciation(e.target.value)}
                placeholder="e.g., Made coffee before my early call and didn't rush me out the door..."
                className="w-full rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1E242B] placeholder:text-[#55606B]/70"
              />

              {polishedPreview && (
                <div className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-xl p-3.5 space-y-1.5">
                  <p className="text-xs font-medium text-[#385347]">
                    Polished specific wording (editable)
                  </p>
                  <textarea
                    rows={2}
                    value={polishedPreview}
                    onChange={(e) => setPolishedPreview(e.target.value)}
                    aria-label="Polished appreciation wording"
                    className="w-full bg-white rounded-lg border border-[#C8D9CF] px-3 py-2 text-sm text-[#1E242B]"
                  />
                </div>
              )}

              {appError && (
                <p className="text-xs text-[#9A5B13]" role="alert">
                  {appError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handlePolishAppreciation}
                  disabled={appLoading}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#C8D9CF] bg-[#EEF4F0] text-[#385347] text-sm font-medium hover:bg-[#E1ECE5] inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{appLoading ? 'Polishing...' : 'Polish with AI'}</span>
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] whitespace-nowrap"
                >
                  Post to Gratitude Wall
                </button>
              </div>
            </form>

            {appreciations.length > 0 && (
              <div className="pt-4 border-t border-[#E6E1D8] space-y-4">
                {appreciations.slice(0, 4).map((item) => {
                  const data = item.payload as AppreciationPayload;
                  return (
                    <div key={item.id} className="space-y-1">
                      <p className="text-xs text-[#55606B]">
                        <span className="font-semibold text-[#1E242B]">
                          From {userNameMap[item.authorId] ?? 'Partner'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{data.specificMoment}</span>
                      </p>
                      <p className="text-sm leading-relaxed text-[#1E242B]">
                        “{data.polishedNote}”
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Tailored Curiosity Cards */}
          <div className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-medium text-[#4A6B5D]">
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Tailored to Approved Manuals</span>
                </div>
                <h2 className="text-xl font-medium text-[#1E242B]">
                  Curiosity Cards
                </h2>
              </div>
              <button
                type="button"
                onClick={handleGenerateCuriosityCard}
                disabled={curiosityLoading}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] text-sm font-medium text-[#1E242B] hover:bg-[#EEF4F0] hover:border-[#C8D9CF] inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#4A6B5D]" aria-hidden="true" />
                <span>
                  {curiosityLoading ? 'Drawing Card...' : 'Draw Tailored Spark'}
                </span>
              </button>
            </div>

            {curiosityError && (
              <p className="text-xs text-[#9A5B13]" role="alert">
                {curiosityError}
              </p>
            )}

            <div className="divide-y divide-[#E6E1D8]">
              {curiosities.slice(0, 3).map((card) => {
                const data = card.payload as CuriosityPayload;
                return (
                  <div key={card.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                    <p className="text-xs text-[#55606B]">{data.theme}</p>
                    <p className="font-editorial text-lg text-[#1E242B] leading-snug">
                      {data.prompt}
                    </p>
                    <div className="space-y-2 text-sm">
                      {data.partnerAResponse && (
                        <p className="text-[#1E242B] bg-[#FAF8F5] rounded-xl px-3.5 py-2.5">
                          <span className="font-semibold text-[#385347]">
                            {coupleLink && coupleLink.partnerAId === viewer.id
                              ? viewer.displayName
                              : partner?.displayName ?? 'Partner A'}
                            :{' '}
                          </span>
                          {data.partnerAResponse}
                        </p>
                      )}
                      {data.partnerBResponse && (
                        <p className="text-[#1E242B] bg-[#FAF8F5] rounded-xl px-3.5 py-2.5">
                          <span className="font-semibold text-[#385347]">
                            {coupleLink && coupleLink.partnerBId === viewer.id
                              ? viewer.displayName
                              : partner?.displayName ?? 'Partner B'}
                            :{' '}
                          </span>
                          {data.partnerBResponse}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={activeCuriosityAnswer[card.id] ?? ''}
                        onChange={(e) =>
                          setActiveCuriosityAnswer((prev) => ({
                            ...prev,
                            [card.id]: e.target.value,
                          }))
                        }
                        aria-label={`Your answer for ${data.theme}`}
                        placeholder={`Add ${viewer.displayName}'s reflection...`}
                        className="flex-1 min-h-[40px] rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] px-3.5 py-2 text-sm text-[#1E242B]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveCuriosityAnswer(card)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] whitespace-nowrap"
                      >
                        Share
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
