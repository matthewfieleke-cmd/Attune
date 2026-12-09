import { useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Link2,
  Lock,
  Phone,
  ShieldAlert,
  Trash2,
  Unlink,
} from 'lucide-react';
import type { AuditLedgerSnapshot } from '../types/attune';

interface AuditAndSafetyWorkspaceProps {
  ledger: AuditLedgerSnapshot;
  viewerName: string;
  storageAdapterName: string;
  isLiveCloudMode?: boolean;
  onUnlinkPartner: () => Promise<void>;
  onRelinkDemoCouple?: () => Promise<void>;
  onGenerateNewInviteCode?: () => Promise<void>;
  onExportData: () => Promise<void>;
  onWipeHistory: (scope: 'SHARED' | 'PERSONAL') => Promise<void>;
  onTriggerQuickHide: () => void;
}

export function AuditAndSafetyWorkspace({
  ledger,
  viewerName,
  storageAdapterName,
  isLiveCloudMode = false,
  onUnlinkPartner,
  onRelinkDemoCouple,
  onGenerateNewInviteCode,
  onExportData,
  onWipeHistory,
  onTriggerQuickHide,
}: AuditAndSafetyWorkspaceProps) {
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState<'SHARED' | 'PERSONAL' | null>(
    null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const visibleCount =
    ledger.visibleToPartner.manualCards.length +
    ledger.visibleToPartner.sharedTurns.length +
    ledger.visibleToPartner.positiveRituals.length;

  const lockedCount =
    ledger.lockedPrivateOnly.vaultItems.length +
    ledger.lockedPrivateOnly.rawVents.length +
    ledger.lockedPrivateOnly.draftManualCards.length +
    ledger.lockedPrivateOnly.unapprovedTurns.length +
    ledger.lockedPrivateOnly.privateChatsCount;

  async function handleUnlinkConfirmed() {
    await onUnlinkPartner();
    setConfirmUnlink(false);
    setStatusMessage(
      'Partner unlinked immediately. Mutual access to shared threads is revoked while your private vault remains intact.'
    );
  }

  async function handleWipeConfirmed(scope: 'SHARED' | 'PERSONAL') {
    await onWipeHistory(scope);
    setConfirmWipe(null);
    setStatusMessage(
      scope === 'SHARED'
        ? 'Shared conversation and ritual history wiped.'
        : 'Personal private vault and raw vent history wiped.'
    );
  }

  return (
    <div className="space-y-10">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E6E1D8]">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-[#55606B] tabular-nums">
            Hard Memory Firewall · Storage Adapter: {storageAdapterName}
          </p>
          <h1 className="text-3xl font-medium text-[#1E242B]">
            What My Partner Can See & Safety Controls
          </h1>
          <p className="text-[15px] text-[#55606B]">
            Complete transparency over every record visible to{' '}
            {ledger.partnerName ?? 'a linked partner'} versus what stays permanently
            locked inside {viewerName}’s private vault.
          </p>
        </div>

        <button
          type="button"
          onClick={onTriggerQuickHide}
          className="min-h-[42px] px-4 py-2 rounded-xl border border-[#CBD5E1] bg-white text-sm font-medium text-[#1E242B] hover:bg-[#EEF2F7] inline-flex items-center gap-2 whitespace-nowrap self-start md:self-auto"
        >
          <EyeOff className="w-4 h-4 text-[#334155]" aria-hidden="true" />
          <span>Quick Hide Screen (Esc)</span>
        </button>
      </header>

      {statusMessage && (
        <div
          className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-xl px-4 py-3 text-sm text-[#385347]"
          role="status"
        >
          {statusMessage}
        </div>
      )}

      {/* Transparency Ledger Comparison */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        {/* Column 1: VISIBLE TO PARTNER */}
        <div className="bg-white border border-[#C8D9CF] rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-[#385347]">
                <Eye className="w-4 h-4" aria-hidden="true" />
                <span>
                  {ledger.linkStatus === 'ACTIVE' && ledger.partnerName
                    ? `Visible to ${ledger.partnerName}`
                    : 'Not Currently Shared (Unlinked / Solo)'}
                </span>
              </div>
              <h2 className="text-2xl font-medium text-[#1E242B]">
                Approved Shared Records
              </h2>
            </div>
            <span className="font-mono text-sm font-medium text-[#385347] tabular-nums">
              {visibleCount} items
            </span>
          </div>

          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-semibold text-[#55606B] mb-2 font-sans">
                Approved Manual Cards ({ledger.visibleToPartner.manualCards.length})
              </h3>
              {ledger.visibleToPartner.manualCards.length === 0 ? (
                <p className="text-sm text-[#55606B]">None shared.</p>
              ) : (
                <ul className="divide-y divide-[#E6E1D8] text-sm">
                  {ledger.visibleToPartner.manualCards.map((c) => (
                    <li key={c.id} className="py-2">
                      <span className="font-medium text-[#1E242B]">{c.title}</span>
                      <p className="text-xs text-[#55606B] line-clamp-2 mt-0.5">
                        {c.body}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-3 border-t border-[#E6E1D8]">
              <h3 className="text-xs font-semibold text-[#55606B] mb-2 font-sans">
                Author-Signed Shared Turns ({ledger.visibleToPartner.sharedTurns.length})
              </h3>
              {ledger.visibleToPartner.sharedTurns.length === 0 ? (
                <p className="text-sm text-[#55606B]">None shared.</p>
              ) : (
                <ul className="divide-y divide-[#E6E1D8] text-sm">
                  {ledger.visibleToPartner.sharedTurns.map((t) => (
                    <li key={t.id} className="py-2">
                      <p className="font-medium text-[#1E242B]">
                        {t.threadTitle} · Turn {t.turnNumber}
                      </p>
                      <p className="text-xs text-[#55606B] line-clamp-2 mt-0.5">
                        {t.layeredSummary.steelMannedContext}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-3 border-t border-[#E6E1D8]">
              <h3 className="text-xs font-semibold text-[#55606B] mb-2 font-sans">
                Shared Calm-Week Rituals ({ledger.visibleToPartner.positiveRituals.length})
              </h3>
              <p className="text-sm text-[#55606B]">
                {ledger.visibleToPartner.positiveRituals.length > 0
                  ? `${ledger.visibleToPartner.positiveRituals.length} pulse check-ins, appreciation notes, and curiosity sparks.`
                  : 'None shared.'}
              </p>
            </div>
          </div>
        </div>

        {/* Column 2: STRICTLY LOCKED IN PRIVATE VAULT */}
        <div className="bg-[#EEF2F7] border border-[#CBD5E1] rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-[#334155]">
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>Strictly Private — Never Accessible to Partner or Shared Mediator</span>
              </div>
              <h2 className="text-2xl font-medium text-[#1E242B]">
                Locked Private Vault
              </h2>
            </div>
            <span className="font-mono text-sm font-medium text-[#334155] tabular-nums">
              {lockedCount} items
            </span>
          </div>

          <div className="space-y-4">
            <div className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-semibold text-[#334155] font-sans">
                Raw Conflict Vents ({ledger.lockedPrivateOnly.rawVents.length})
              </h3>
              {ledger.lockedPrivateOnly.rawVents.length === 0 ? (
                <p className="text-sm text-[#55606B]">No raw vents stored.</p>
              ) : (
                <ul className="divide-y divide-[#E6E1D8] text-sm">
                  {ledger.lockedPrivateOnly.rawVents.map((v) => (
                    <li key={v.id} className="py-2">
                      <p className="text-xs text-[#55606B] tabular-nums">
                        {v.threadTitle} · {v.inputModality} · Heat {v.arousalLevel}/10 ·{' '}
                        {v.safetyRegime}
                      </p>
                      <p className="text-xs text-[#1E242B] line-clamp-2 mt-0.5">
                        “{v.rawTranscript}”
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-2 text-sm">
              <h3 className="text-xs font-semibold text-[#334155] font-sans">
                Private Profile Traits & Drafts
              </h3>
              <p className="text-[#55606B] tabular-nums">
                {ledger.lockedPrivateOnly.vaultItems.length} private vault traits ·{' '}
                {ledger.lockedPrivateOnly.draftManualCards.length} unpublished manual
                drafts · {ledger.lockedPrivateOnly.unapprovedTurns.length} unsigned
                turn previews · {ledger.lockedPrivateOnly.privateChatsCount} private
                coaching/intake messages.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Account Independence, 1-Tap Unlinking & Data Portability */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-xl font-medium text-[#1E242B]">
              Account Independence & 1-Tap Decoupling
            </h2>
            <p className="text-sm text-[#55606B]">
              Your account is completely independent. Unlinking revokes mutual access
              to shared couple threads immediately while preserving your private
              vault intact.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {ledger.linkStatus === 'ACTIVE' ? (
              confirmUnlink ? (
                <div className="flex flex-wrap items-center gap-2 bg-[#FBF1F1] border border-[#E7C8C8] rounded-xl px-4 py-2.5">
                  <span className="text-xs font-medium text-[#8C3B3B]">
                    Confirm 1-tap unlink from {ledger.partnerName}?
                  </span>
                  <button
                    type="button"
                    onClick={handleUnlinkConfirmed}
                    className="min-h-[36px] px-3 py-1 rounded-lg bg-[#8C3B3B] text-white text-xs font-medium"
                  >
                    Yes, Unlink Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmUnlink(false)}
                    className="min-h-[36px] px-3 py-1 rounded-lg bg-white border border-[#E6E1D8] text-xs text-[#55606B]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmUnlink(true)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E7C8C8] bg-[#FBF1F1] text-[#8C3B3B] text-sm font-medium hover:bg-[#F6E3E3] inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <Unlink className="w-4 h-4" aria-hidden="true" />
                  <span>1-Tap Unlink Partner</span>
                </button>
              )
            ) : isLiveCloudMode && onGenerateNewInviteCode ? (
              <button
                type="button"
                onClick={async () => {
                  await onGenerateNewInviteCode();
                  setStatusMessage(
                    'Fresh 6-character invite code created. Share it from Coach & Intake → Couple Linking whenever you are ready.'
                  );
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Link2 className="w-4 h-4" aria-hidden="true" />
                <span>Generate New Invite Code</span>
              </button>
            ) : onRelinkDemoCouple ? (
              <button
                type="button"
                onClick={onRelinkDemoCouple}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Link2 className="w-4 h-4" aria-hidden="true" />
                <span>Re-Link Demo Couple</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={onExportData}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] text-sm font-medium text-[#1E242B] hover:bg-[#EEF4F0] inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Export My Data (JSON)</span>
            </button>
          </div>

          <div className="pt-4 border-t border-[#E6E1D8] flex flex-wrap items-center gap-3">
            {confirmWipe ? (
              <div className="flex flex-wrap items-center gap-2 bg-[#FBF1F1] border border-[#E7C8C8] rounded-xl px-4 py-2.5">
                <span className="text-xs font-medium text-[#8C3B3B]">
                  Permanently wipe{' '}
                  {confirmWipe === 'SHARED' ? 'shared couple history' : 'personal vault history'}?
                </span>
                <button
                  type="button"
                  onClick={() => handleWipeConfirmed(confirmWipe)}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-[#8C3B3B] text-white text-xs font-medium"
                >
                  Confirm Wipe
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmWipe(null)}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-white border border-[#E6E1D8] text-xs text-[#55606B]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmWipe('SHARED')}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E6E1D8] text-xs font-medium text-[#55606B] hover:text-[#8C3B3B] inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Wipe Shared History</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmWipe('PERSONAL')}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E6E1D8] text-xs font-medium text-[#55606B] hover:text-[#8C3B3B] inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Wipe Personal History</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Discreet Confidential Support Resources */}
        <div className="lg:col-span-5 bg-[#FBF1F1] border border-[#E7C8C8] rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[#8C3B3B]">
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            <span>Confidential Safety & Autonomy Support</span>
          </div>
          <h2 className="text-xl font-medium text-[#1E242B]">
            If home ever feels unsafe
          </h2>
          <p className="text-sm text-[#1E242B] leading-relaxed">
            Couple mediation is only appropriate when both partners feel safe speaking
            honestly without fear of intimidation, surveillance, or retaliation. Free,
            24/7 confidential advocates are always available:
          </p>
          <ul className="space-y-2 text-sm text-[#1E242B]">
            <li className="flex items-center gap-2 font-medium">
              <Phone className="w-4 h-4 text-[#8C3B3B] shrink-0" aria-hidden="true" />
              <span>National Domestic Violence Hotline: 1-800-799-SAFE (7233)</span>
            </li>
            <li className="pl-6 text-[#55606B]">
              Text <strong className="text-[#1E242B]">START</strong> to{' '}
              <strong className="text-[#1E242B]">88788</strong> (24/7 confidential SMS)
            </li>
            <li className="pl-6 text-[#55606B]">
              Press <strong className="text-[#1E242B]">Esc</strong> anywhere in Attune
              to switch instantly to a neutral personal notes screen without losing
              your data.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
