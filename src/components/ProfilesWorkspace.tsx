import { useState } from 'react';
import {
  Award,
  Check,
  Edit3,
  Inbox,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeDecayedConfidence,
  daysSince,
  getDirectnessLabel,
  isReadyForGrowthGraduation,
} from '../lib/clinicalRules';
import type { ScopedViewerSnapshot } from '../storage/StorageRepository';
import type {
  ManualCardType,
  PrivateVaultItem,
  SharedManualCard,
  VaultCategory,
} from '../types/attune';
import { PrivateVaultSignpost, SharedSpaceSignpost } from './PrivacySignpost';

interface ProfilesWorkspaceProps {
  snapshot: ScopedViewerSnapshot;
  onUpdateDirectness: (level: number) => Promise<void>;
  onUpsertVaultItem: (item: PrivateVaultItem) => Promise<void>;
  onDeleteVaultItem: (itemId: string) => Promise<void>;
  onGraduateVaultItem: (itemId: string) => Promise<void>;
  onUpsertManualCard: (card: SharedManualCard) => Promise<void>;
  onDeleteManualCard: (cardId: string) => Promise<void>;
  onSubmitProposal: (observation: string) => Promise<void>;
  onResolveProposal: (
    proposalId: string,
    decision: 'APPROVED' | 'DECLINED',
    editedObservation?: string
  ) => Promise<void>;
}

const CARD_TYPE_LABELS: Record<ManualCardType, string> = {
  STRENGTHS_UNDER_STRESS: 'My Strengths Under Stress',
  HARD_CONVERSATIONS: 'How to Bring Up Hard Things With Me',
  REACTIVITY_TRANSLATION: 'What My Withdrawal / Reactivity Actually Means',
  BEST_REPAIR: 'Best Ways to Repair With Me',
};

const CATEGORY_LABELS: Record<VaultCategory, string> = {
  ATTACHMENT: 'Attachment Pattern',
  TRIGGER: 'Active Trigger',
  STRENGTH: 'Core Strength',
  BLIND_SPOT: 'Growth Edge / Blind Spot',
  COACH_NOTE: 'Coaching Note',
  OVERRIDDEN_TRAIT: 'Archived',
};

export function ProfilesWorkspace({
  snapshot,
  onUpdateDirectness,
  onUpsertVaultItem,
  onDeleteVaultItem,
  onGraduateVaultItem,
  onUpsertManualCard,
  onDeleteManualCard,
  onSubmitProposal,
  onResolveProposal,
}: ProfilesWorkspaceProps) {
  const {
    viewer,
    partner,
    coupleLink,
    ownVaultItems,
    ownOverriddenTraits,
    ownManualCards,
    partnerApprovedManualCards,
    incomingProposals,
  } = snapshot;

  // Add/Edit Vault Item Form
  const [newVaultCategory, setNewVaultCategory] =
    useState<VaultCategory>('BLIND_SPOT');
  const [newVaultTitle, setNewVaultTitle] = useState('');
  const [newVaultContent, setNewVaultContent] = useState('');
  const [editingVaultId, setEditingVaultId] = useState<string | null>(null);
  const [editVaultTitle, setEditVaultTitle] = useState('');
  const [editVaultContent, setEditVaultContent] = useState('');

  // Add/Edit Shared Manual Card
  const [newCardType, setNewCardType] =
    useState<ManualCardType>('HARD_CONVERSATIONS');
  const [newCardBody, setNewCardBody] = useState('');
  const [newCardApproved, setNewCardApproved] = useState(true);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editCardBody, setEditCardBody] = useState('');

  // Partner Proposals
  const [proposalDraft, setProposalDraft] = useState('');
  const [proposalSentFeedback, setProposalSentFeedback] = useState(false);
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [editedProposalText, setEditedProposalText] = useState('');

  const pendingIncoming = incomingProposals.filter((p) => p.status === 'PENDING');

  async function handleAddVaultItem(e: React.FormEvent) {
    e.preventDefault();
    if (!newVaultTitle.trim() || !newVaultContent.trim()) return;
    await onUpsertVaultItem({
      id: `vault_${viewer.id}_${Date.now()}`,
      ownerId: viewer.id,
      category: newVaultCategory,
      title: newVaultTitle.trim(),
      content: newVaultContent.trim(),
      confidenceWeight: 0.85,
      lastReinforcedAt: new Date().toISOString(),
      deletedByUser: false,
    });
    setNewVaultTitle('');
    setNewVaultContent('');
  }

  async function handleSaveVaultEdit(item: PrivateVaultItem) {
    if (!editVaultTitle.trim() || !editVaultContent.trim()) return;
    await onUpsertVaultItem({
      ...item,
      title: editVaultTitle.trim(),
      content: editVaultContent.trim(),
      lastReinforcedAt: new Date().toISOString(),
    });
    setEditingVaultId(null);
  }

  async function handleAddManualCard(e: React.FormEvent) {
    e.preventDefault();
    if (!newCardBody.trim()) return;
    await onUpsertManualCard({
      id: `manual_${viewer.id}_${Date.now()}`,
      ownerId: viewer.id,
      coupleId: coupleLink?.status === 'ACTIVE' ? coupleLink.id : null,
      cardType: newCardType,
      title: CARD_TYPE_LABELS[newCardType],
      body: newCardBody.trim(),
      approvedByOwner: newCardApproved,
    });
    setNewCardBody('');
  }

  async function handleSaveManualEdit(card: SharedManualCard) {
    if (!editCardBody.trim()) return;
    await onUpsertManualCard({
      ...card,
      body: editCardBody.trim(),
    });
    setEditingCardId(null);
  }

  async function handleSendProposal(e: React.FormEvent) {
    e.preventDefault();
    if (!proposalDraft.trim()) return;
    await onSubmitProposal(proposalDraft.trim());
    setProposalDraft('');
    setProposalSentFeedback(true);
    window.setTimeout(() => setProposalSentFeedback(false), 3500);
  }

  return (
    <div className="space-y-10">
      <header className="space-y-2 pb-6 border-b border-[#E6E1D8]">
        <h1 className="text-3xl font-medium text-[#1E242B]">
          Two-Tier Living Profiles
        </h1>
        <p className="text-[15px] text-[#55606B] max-w-3xl">
          You own every word on your profile. Your Tier 1 Private Coaching Vault stays
          strictly behind the memory firewall, while your Tier 2 Shared Manual shares
          only the cards you explicitly approve.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* TIER 1: PRIVATE COACHING VAULT (SLATE-INDIGO) */}
        <section
          className="lg:col-span-6 space-y-6"
          aria-label="Tier 1 Private Coaching Vault"
        >
          <div className="bg-[#EEF2F7] border border-[#CBD5E1] rounded-2xl p-6 space-y-5">
            <div className="space-y-2">
              <PrivateVaultSignpost />
              <h2 className="text-2xl font-medium text-[#1E242B]">
                Tier 1 · {viewer.displayName}’s Private Coaching Vault
              </h2>
              <p className="text-sm text-[#55606B]">
                Growth edges automatically decay in weight over time as healthier
                sessions accumulate. Deleting a blind spot removes it from your
                profile immediately.
              </p>
            </div>

            {/* Coaching Directness Slider (1-5) */}
            <div className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-4">
                <label
                  htmlFor="directness-slider"
                  className="text-sm font-semibold text-[#1E242B]"
                >
                  Preferred Coaching Directness
                </label>
                <span className="text-xs font-mono font-medium text-[#334155] tabular-nums">
                  {getDirectnessLabel(viewer.coachingDirectness)}
                </span>
              </div>
              <input
                id="directness-slider"
                type="range"
                min={1}
                max={5}
                step={1}
                value={viewer.coachingDirectness}
                onChange={(e) => onUpdateDirectness(Number(e.target.value))}
                className="w-full accent-[#334155]"
              />
              <div className="flex justify-between text-[11px] text-[#55606B]">
                <span>1 · Gentle & Grounding</span>
                <span>5 · Crisp & Candid</span>
              </div>
            </div>

            {/* Vault Items with Exponential Recency Decay + Celebrate Growth */}
            <div className="space-y-3">
              {ownVaultItems.length === 0 ? (
                <p className="text-sm text-[#55606B] py-4">
                  No private vault insights yet. Complete voice onboarding or add a
                  personal reflection below.
                </p>
              ) : (
                ownVaultItems.map((item) => {
                  const decayed = computeDecayedConfidence(
                    item.confidenceWeight,
                    item.lastReinforcedAt
                  );
                  const pct = Math.round(decayed * 100);
                  const elapsedDays = daysSince(item.lastReinforcedAt);
                  const readyToGraduate = isReadyForGrowthGraduation(item);
                  const isEditing = editingVaultId === item.id;

                  return (
                    <div
                      key={item.id}
                      className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-3"
                    >
                      {isEditing ? (
                        <div className="space-y-2.5">
                          <input
                            type="text"
                            value={editVaultTitle}
                            onChange={(e) => setEditVaultTitle(e.target.value)}
                            aria-label="Edit trait title"
                            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#1E242B]"
                          />
                          <textarea
                            rows={2}
                            value={editVaultContent}
                            onChange={(e) => setEditVaultContent(e.target.value)}
                            aria-label="Edit trait description"
                            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#1E242B]"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveVaultEdit(item)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#334155] text-white text-xs font-medium"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingVaultId(null)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-xs text-[#55606B]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                              <p className="text-xs text-[#55606B] tabular-nums">
                                {CATEGORY_LABELS[item.category]} · Recency weight{' '}
                                {pct}% · {elapsedDays}d ago
                              </p>
                              <h3 className="text-base font-semibold text-[#1E242B] font-sans">
                                {item.title}
                              </h3>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label={`Edit ${item.title}`}
                                onClick={() => {
                                  setEditingVaultId(item.id);
                                  setEditVaultTitle(item.title);
                                  setEditVaultContent(item.content);
                                }}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#55606B] hover:bg-[#EEF2F7] hover:text-[#1E242B]"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${item.title}`}
                                onClick={() => onDeleteVaultItem(item.id)}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#55606B] hover:bg-[#FBF1F1] hover:text-[#8C3B3B]"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <p className="text-sm text-[#55606B] leading-relaxed">
                            {item.content}
                          </p>

                          {/* Recency Decay Meter */}
                          <div className="h-1.5 w-full bg-[#EEF2F7] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#334155]/70 rounded-full"
                              style={{ width: `${Math.max(8, pct)}%` }}
                            />
                          </div>

                          {readyToGraduate && (
                            <div className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                              <div className="space-y-0.5">
                                <p className="text-xs font-semibold text-[#385347] flex items-center gap-1.5">
                                  <Award className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Celebrate Growth Check-In</span>
                                </p>
                                <p className="text-xs text-[#55606B]">
                                  This pattern hasn’t recurred in {elapsedDays} days.
                                  Ready to graduate it into a strength?
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => onGraduateVaultItem(item.id)}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#4A6B5D] text-white text-xs font-medium hover:bg-[#385347] whitespace-nowrap"
                              >
                                Graduate Growth Edge
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {ownOverriddenTraits.length > 0 && (
              <p className="text-xs text-[#55606B] pt-1">
                {ownOverriddenTraits.length} removed growth edge
                {ownOverriddenTraits.length > 1 ? 's are' : ' is'} honored as hidden
                from your profile (your private coach will only gently check in if a
                matching habit recurs).
              </p>
            )}

            {/* Add Private Trait Form */}
            <form
              onSubmit={handleAddVaultItem}
              className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-3"
            >
              <p className="text-xs font-semibold text-[#334155]">
                Add to Private Vault
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={newVaultCategory}
                  onChange={(e) =>
                    setNewVaultCategory(e.target.value as VaultCategory)
                  }
                  aria-label="Private trait category"
                  className="min-h-[40px] rounded-lg border border-[#CBD5E1] bg-[#FAF8F5] px-2.5 text-sm text-[#1E242B]"
                >
                  <option value="BLIND_SPOT">Growth Edge / Blind Spot</option>
                  <option value="TRIGGER">Active Trigger</option>
                  <option value="ATTACHMENT">Attachment Pattern</option>
                  <option value="STRENGTH">Core Strength</option>
                </select>
                <input
                  type="text"
                  value={newVaultTitle}
                  onChange={(e) => setNewVaultTitle(e.target.value)}
                  placeholder="Short title..."
                  aria-label="Private trait title"
                  className="sm:col-span-2 min-h-[40px] rounded-lg border border-[#CBD5E1] bg-[#FAF8F5] px-3 text-sm text-[#1E242B]"
                />
              </div>
              <textarea
                rows={2}
                value={newVaultContent}
                onChange={(e) => setNewVaultContent(e.target.value)}
                placeholder="Describe what helps you notice or work through this..."
                aria-label="Private trait details"
                className="w-full rounded-lg border border-[#CBD5E1] bg-[#FAF8F5] px-3 py-2 text-sm text-[#1E242B]"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#334155] text-white text-sm font-medium hover:bg-[#1E293B] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Save Privately</span>
              </button>
            </form>
          </div>
        </section>

        {/* TIER 2: SHARED "HOW TO WORK WITH ME" MANUAL + PARTNER PROPOSALS (SAGE) */}
        <section
          className="lg:col-span-6 space-y-6"
          aria-label="Tier 2 Shared Manual"
        >
          {/* Private Inbox for Partner Gentle Observation Proposals */}
          {pendingIncoming.length > 0 && (
            <div className="bg-white border border-[#C8D9CF] rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[#385347]">
                <Inbox className="w-4 h-4" aria-hidden="true" />
                <span>
                  Private Proposal Inbox · Declining stays private and never sends a
                  harsh alert
                </span>
              </div>
              <h2 className="text-xl font-medium text-[#1E242B]">
                Gentle Observation Proposals from {partner?.displayName ?? 'Partner'}
              </h2>

              <div className="space-y-4">
                {pendingIncoming.map((prop) => {
                  const isEditingProp = editingProposalId === prop.id;
                  return (
                    <div
                      key={prop.id}
                      className="bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl p-4 space-y-3"
                    >
                      {isEditingProp ? (
                        <textarea
                          rows={3}
                          value={editedProposalText}
                          onChange={(e) => setEditedProposalText(e.target.value)}
                          aria-label="Edit proposal before approving"
                          className="w-full rounded-lg border border-[#C8D9CF] bg-white px-3 py-2 text-sm text-[#1E242B]"
                        />
                      ) : (
                        <p className="text-sm text-[#1E242B] leading-relaxed">
                          “{prop.proposedObservation}”
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        {isEditingProp ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await onResolveProposal(
                                prop.id,
                                'APPROVED',
                                editedProposalText
                              );
                              setEditingProposalId(null);
                            }}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#4A6B5D] text-white text-xs font-medium inline-flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Save & Approve</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onResolveProposal(prop.id, 'APPROVED')}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#4A6B5D] text-white text-xs font-medium hover:bg-[#385347] inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Approve to Manual</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProposalId(prop.id);
                                setEditedProposalText(prop.proposedObservation);
                              }}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#E6E1D8] bg-white text-xs font-medium text-[#1E242B]"
                            >
                              Edit & Approve
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onResolveProposal(prop.id, 'DECLINED')}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#E6E1D8] bg-white text-xs text-[#55606B] hover:text-[#1E242B] inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Decline Privately</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Own Shared Manual Cards */}
          <div className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-2xl p-6 space-y-5">
            <div className="space-y-1.5">
              <SharedSpaceSignpost partnerName={partner?.displayName} />
              <h2 className="text-2xl font-medium text-[#1E242B]">
                Tier 2 · {viewer.displayName}’s “How to Work With Me” Manual
              </h2>
              <p className="text-sm text-[#55606B]">
                Only cards toggled to Shared are visible to{' '}
                {partner?.displayName ?? 'a linked partner'} and the Shared Mediator.
              </p>
            </div>

            <div className="space-y-3">
              {ownManualCards.map((card) => {
                const isEditing = editingCardId === card.id;
                return (
                  <div
                    key={card.id}
                    className="bg-white border border-[#C8D9CF] rounded-xl p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-xs text-[#55606B]">
                          {card.approvedByOwner
                            ? `Visible to ${partner?.displayName ?? 'linked partner'}`
                            : 'Private draft — hidden from partner'}
                        </p>
                        <h3 className="text-base font-semibold text-[#1E242B] font-sans">
                          {card.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onUpsertManualCard({
                              ...card,
                              approvedByOwner: !card.approvedByOwner,
                            })
                          }
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap ${
                            card.approvedByOwner
                              ? 'bg-[#EEF4F0] text-[#385347] border border-[#C8D9CF]'
                              : 'bg-[#FAF8F5] text-[#55606B] border border-[#E6E1D8]'
                          }`}
                        >
                          {card.approvedByOwner ? 'Shared' : 'Draft Only'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit manual card ${card.title}`}
                          onClick={() => {
                            setEditingCardId(card.id);
                            setEditCardBody(card.body);
                          }}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#55606B] hover:bg-[#EEF4F0]"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove manual card ${card.title}`}
                          onClick={() => onDeleteManualCard(card.id)}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#55606B] hover:bg-[#FBF1F1] hover:text-[#8C3B3B]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-2">
                        <textarea
                          rows={3}
                          value={editCardBody}
                          onChange={(e) => setEditCardBody(e.target.value)}
                          aria-label="Edit manual card body"
                          className="w-full rounded-lg border border-[#C8D9CF] px-3 py-2 text-sm text-[#1E242B]"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveManualEdit(card)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#4A6B5D] text-white text-xs font-medium"
                          >
                            Save Card
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCardId(null)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E6E1D8] text-xs text-[#55606B]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-[#1E242B] leading-relaxed">
                        {card.body}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Add Shared Manual Card */}
            <form
              onSubmit={handleAddManualCard}
              className="bg-white border border-[#C8D9CF] rounded-xl p-4 space-y-3"
            >
              <p className="text-xs font-semibold text-[#385347]">
                Add a “How to Work With Me” Card
              </p>
              <select
                value={newCardType}
                onChange={(e) =>
                  setNewCardType(e.target.value as ManualCardType)
                }
                aria-label="Manual card type"
                className="w-full min-h-[40px] rounded-lg border border-[#C8D9CF] bg-[#FAF8F5] px-3 text-sm text-[#1E242B]"
              >
                {Object.entries(CARD_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                value={newCardBody}
                onChange={(e) => setNewCardBody(e.target.value)}
                placeholder="Write a helpful cue your partner can lean on during tense moments..."
                aria-label="Manual card content"
                className="w-full rounded-lg border border-[#C8D9CF] bg-[#FAF8F5] px-3 py-2 text-sm text-[#1E242B]"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-[#1E242B]">
                  <input
                    type="checkbox"
                    checked={newCardApproved}
                    onChange={(e) => setNewCardApproved(e.target.checked)}
                    className="accent-[#4A6B5D]"
                  />
                  <span>Approve for partner visibility now</span>
                </label>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] whitespace-nowrap"
                >
                  Save Manual Card
                </button>
              </div>
            </form>
          </div>

          {/* Partner's Approved Manual + Gentle Observation Proposal Sender */}
          {partner && (
            <div className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-5">
              <div className="space-y-1">
                <h2 className="text-xl font-medium text-[#1E242B]">
                  {partner.displayName}’s Approved Manual
                </h2>
                <p className="text-xs text-[#55606B]">
                  Cards {partner.displayName} has explicitly chosen to share with you.
                </p>
              </div>

              {partnerApprovedManualCards.length === 0 ? (
                <p className="text-sm text-[#55606B]">
                  {partner.displayName} has not shared any manual cards yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E6E1D8]">
                  {partnerApprovedManualCards.map((card) => (
                    <div key={card.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                      <h3 className="text-sm font-semibold text-[#385347] font-sans">
                        {card.title}
                      </h3>
                      <p className="text-sm text-[#1E242B] leading-relaxed">
                        {card.body}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={handleSendProposal}
                className="pt-4 border-t border-[#E6E1D8] space-y-3"
              >
                <label
                  htmlFor="proposal-input"
                  className="block text-sm font-medium text-[#1E242B]"
                >
                  Submit a Gentle Observation Proposal for {partner.displayName}
                </label>
                <p className="text-xs text-[#55606B]">
                  Lands privately in {partner.displayName}’s inbox to approve, reword,
                  or decline. Never overwrites their profile directly.
                </p>
                <textarea
                  id="proposal-input"
                  rows={2}
                  value={proposalDraft}
                  onChange={(e) => setProposalDraft(e.target.value)}
                  placeholder={`e.g., I notice you open up much more easily when we take a walk before talking through finances...`}
                  className="w-full rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1E242B]"
                />
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Send Gentle Proposal</span>
                  </button>
                  {proposalSentFeedback && (
                    <span className="text-xs font-medium text-[#385347]">
                      Delivered to {partner.displayName}’s private inbox.
                    </span>
                  )}
                </div>
              </form>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
