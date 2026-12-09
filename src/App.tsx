import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  Check,
  Copy,
  Database,
  EyeOff,
  Home,
  Link2,
  LogOut,
  MessageSquareHeart,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  createDemoCoupleState,
  createFreshSoloState,
  DEMO_PARTNER_A_ID,
  DEMO_PARTNER_B_ID,
} from './lib/demoSeed';
import { auth, testFirestoreConnection } from './lib/firebase';
import { FirestoreVaultRepository } from './storage/FirestoreVaultRepository';
import { IsolatedLocalVaultRepository } from './storage/IsolatedLocalVaultRepository';
import type {
  ScopedViewerSnapshot,
  StorageRepository,
} from './storage/StorageRepository';
import type {
  ActivePerspective,
  AuditLedgerSnapshot,
  ConflictThread,
  CuratedSharedTurn,
  PositiveRitual,
  PrivateChatMessage,
  PrivateVaultItem,
  RawPrivateVent,
  SharedManualCard,
  SharedMediatorInsight,
  WorkspaceTab,
} from './types/attune';
import { AuditAndSafetyWorkspace } from './components/AuditAndSafetyWorkspace';
import { AuthGateScreen } from './components/AuthGateScreen';
import { CalmWeekHome } from './components/CalmWeekHome';
import { CoachAndIntakeWorkspace } from './components/CoachAndIntakeWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MediationWorkspace } from './components/MediationWorkspace';
import { ProfilesWorkspace } from './components/ProfilesWorkspace';
import { QuickHideScreen } from './components/QuickHideScreen';

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  shortLabel: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  {
    id: 'mediation',
    label: 'Mediation',
    shortLabel: 'Mediate',
    icon: MessageSquareHeart,
  },
  { id: 'coach', label: 'Coach & Intake', shortLabel: 'Coach', icon: Sparkles },
  { id: 'profiles', label: 'Profiles', shortLabel: 'Profiles', icon: UserCheck },
  {
    id: 'audit',
    label: 'Audit & Safety',
    shortLabel: 'Safety',
    icon: ShieldCheck,
  },
];

type AppMode = 'FIREBASE' | 'DEMO_SANDBOX';

function AttuneShell() {
  const firestoreRepo = useMemo(() => new FirestoreVaultRepository(), []);
  const demoRepo = useMemo(() => new IsolatedLocalVaultRepository(), []);

  const [mode, setMode] = useState<AppMode>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('demo') === '1') return 'DEMO_SANDBOX';
    }
    return 'FIREBASE';
  });

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudInitError, setCloudInitError] = useState<string | null>(null);

  const [perspective, setPerspective] = useState<ActivePerspective>('PARTNER_A');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('home');
  const [focusedThreadId, setFocusedThreadId] = useState<string | null>(null);
  const [quickHideActive, setQuickHideActive] = useState(false);

  const [snapshot, setSnapshot] = useState<ScopedViewerSnapshot | null>(null);
  const [auditLedger, setAuditLedger] = useState<AuditLedgerSnapshot | null>(
    null
  );
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [copiedHeaderCode, setCopiedHeaderCode] = useState(false);

  const isLiveCloudMode = mode === 'FIREBASE' && Boolean(firebaseUser);
  const repo: StorageRepository = isLiveCloudMode ? firestoreRepo : demoRepo;

  const activeUserId = isLiveCloudMode
    ? firebaseUser!.uid
    : perspective === 'PARTNER_B'
      ? DEMO_PARTNER_B_ID
      : DEMO_PARTNER_A_ID;

  // Startup Firestore connectivity verification + Auth state listener
  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        setMode('FIREBASE');
      }
    });
    return () => unsub();
  }, []);

  // Demo Sandbox manual refresh helper
  const refreshDemoData = useCallback(async () => {
    if (mode !== 'DEMO_SANDBOX') return;
    const demoUid =
      perspective === 'PARTNER_B' ? DEMO_PARTNER_B_ID : DEMO_PARTNER_A_ID;
    const [scoped, ledger] = await Promise.all([
      demoRepo.getScopedSnapshot(demoUid),
      demoRepo.getAuditLedger(demoUid),
    ]);
    setSnapshot(scoped);
    setAuditLedger(ledger);
  }, [demoRepo, mode, perspective]);

  // Subscribe to live Firestore vault OR load Demo Sandbox
  useEffect(() => {
    if (mode === 'DEMO_SANDBOX') {
      setCloudInitError(null);
      refreshDemoData();
      return;
    }

    if (!authReady || !firebaseUser) {
      setSnapshot(null);
      setAuditLedger(null);
      return;
    }

    let unsub: (() => void) | null = null;
    let cancelled = false;
    setCloudInitError(null);

    (async () => {
      try {
        await firestoreRepo.ensureUserInitialized({
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName,
        });
        if (cancelled) return;
        unsub = firestoreRepo.subscribeToScopedSnapshot(
          firebaseUser.uid,
          ({ snapshot: nextSnap, ledger: nextLedger }) => {
            if (!cancelled) {
              setSnapshot(nextSnap);
              setAuditLedger(nextLedger);
            }
          },
          (err) => {
            if (!cancelled) {
              setCloudInitError(err.message);
            }
          }
        );
      } catch (err) {
        if (!cancelled) {
          setCloudInitError(
            err instanceof Error
              ? err.message
              : 'Could not initialize your private cloud vault.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, [authReady, firebaseUser, firestoreRepo, mode, refreshDemoData]);

  // Global Esc shortcut for discreet Quick Hide toggle
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setQuickHideActive((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const afterMutation = useCallback(async () => {
    if (mode === 'DEMO_SANDBOX') {
      await refreshDemoData();
    }
  }, [mode, refreshDemoData]);

  function showNotice(msg: string) {
    setNoticeBanner(msg);
    window.setTimeout(() => setNoticeBanner(null), 5000);
  }

  function handleSwitchPerspective(next: ActivePerspective) {
    setPerspective(next);
    if (next === 'CO_PRESENT') {
      setActiveTab('mediation');
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    setPerspective('PARTNER_A');
    setActiveTab('home');
    setSnapshot(null);
    setAuditLedger(null);
  }

  async function handleCopyHeaderInviteCode() {
    const code = snapshot?.coupleLink?.inviteCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedHeaderCode(true);
      window.setTimeout(() => setCopiedHeaderCode(false), 2500);
    } catch {
      setCopiedHeaderCode(false);
    }
  }

  async function handleSeedDemoCouple() {
    await demoRepo.seedState(createDemoCoupleState());
    setPerspective('PARTNER_A');
    await refreshDemoData();
    showNotice(
      'Demo couple seeded (Maya & Jordan · Green IBCT, Amber power-imbalance, Red safety pause, proposals & rituals).'
    );
  }

  async function handleResetFreshSolo() {
    await demoRepo.seedState(createFreshSoloState());
    setPerspective('PARTNER_A');
    setActiveTab('coach');
    await refreshDemoData();
    showNotice('Reset to fresh Solo-First onboarding mode.');
  }

  async function handleExportUserData() {
    const exported = await repo.exportUserData(activeUserId);
    const blob = new Blob([JSON.stringify(exported, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `attune-${snapshot?.viewer.displayName.toLowerCase() ?? 'account'}-export.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  if (quickHideActive) {
    return <QuickHideScreen onReturn={() => setQuickHideActive(false)} />;
  }

  // Gate unauthenticated users on serene Google Sign-In screen (no prefilled demo couple!)
  if (mode === 'FIREBASE') {
    if (!authReady) {
      return (
        <div className="min-h-screen bg-[#FAF8F5] text-[#55606B] flex items-center justify-center text-sm">
          Connecting to your private vault...
        </div>
      );
    }

    if (!firebaseUser) {
      return (
        <AuthGateScreen
          onEnterDemoSandbox={() => {
            setPerspective('PARTNER_A');
            setActiveTab('home');
            setMode('DEMO_SANDBOX');
          }}
        />
      );
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1E242B] pb-20 md:pb-12">
      {/* Top Context Strip: Clean Account & Couple Status in Live Cloud Mode, or Perspective Switcher in Demo Sandbox */}
      {isLiveCloudMode ? (
        <div
          className="bg-[#F3EFE8] border-b border-[#E6E1D8] px-4 sm:px-6 py-2"
          role="region"
          aria-label="Account and couple sync status"
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-medium text-[#1E242B]">
                {snapshot?.viewer.displayName ??
                  firebaseUser?.displayName ??
                  'Your Account'}
              </span>
              <span className="text-[#CBD5E1]" aria-hidden="true">
                ·
              </span>
              {snapshot?.coupleLink?.status === 'ACTIVE' && snapshot.partner ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-[#385347]">
                  <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Linked live with {snapshot.partner.displayName}</span>
                </span>
              ) : snapshot?.coupleLink?.status === 'PENDING' ? (
                <div className="inline-flex flex-wrap items-center gap-2">
                  <span className="text-[#55606B]">
                    Solo Mode · Invite Code:
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyHeaderInviteCode}
                    title="Copy 6-character invite code for your partner"
                    className="px-2 py-0.5 rounded-md bg-white border border-[#C8D9CF] font-mono font-semibold tracking-wider text-[#385347] hover:bg-[#EEF4F0] inline-flex items-center gap-1"
                  >
                    <span>{snapshot.coupleLink.inviteCode}</span>
                    {copiedHeaderCode ? (
                      <Check className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3" aria-hidden="true" />
                    )}
                  </button>
                </div>
              ) : (
                <span className="text-[#55606B]">Unlinked · Solo Vault</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleSwitchPerspective(
                    perspective === 'CO_PRESENT' ? 'PARTNER_A' : 'CO_PRESENT'
                  )
                }
                className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                  perspective === 'CO_PRESENT'
                    ? 'bg-[#4A6B5D] border-[#4A6B5D] text-white'
                    : 'bg-white border-[#E6E1D8] text-[#55606B] hover:text-[#1E242B]'
                }`}
              >
                <Users className="w-3 h-3" aria-hidden="true" />
                <span>
                  {perspective === 'CO_PRESENT'
                    ? 'Exit Side-by-Side'
                    : 'Side-by-Side Mode'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-2.5 py-1 rounded-lg bg-white border border-[#E6E1D8] text-[#55606B] hover:text-[#1E242B] inline-flex items-center gap-1 whitespace-nowrap"
              >
                <LogOut className="w-3 h-3" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="bg-[#F3EFE8] border-b border-[#E6E1D8] px-4 sm:px-6 py-2"
          role="region"
          aria-label="Offline demo sandbox switcher"
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[#9A5B13] font-semibold mr-1">
                Offline Demo:
              </span>
              <div className="inline-flex flex-wrap items-center gap-1 p-0.5 bg-white border border-[#E6E1D8] rounded-lg max-w-full">
                <button
                  type="button"
                  onClick={() => handleSwitchPerspective('PARTNER_A')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                    perspective === 'PARTNER_A'
                      ? 'bg-[#334155] text-white'
                      : 'text-[#55606B] hover:text-[#1E242B]'
                  }`}
                >
                  <span className="sm:hidden">Maya (A)</span>
                  <span className="hidden sm:inline">Partner A (Maya)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchPerspective('PARTNER_B')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                    perspective === 'PARTNER_B'
                      ? 'bg-[#334155] text-white'
                      : 'text-[#55606B] hover:text-[#1E242B]'
                  }`}
                >
                  <span className="sm:hidden">Jordan (B)</span>
                  <span className="hidden sm:inline">Partner B (Jordan)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchPerspective('CO_PRESENT')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap ${
                    perspective === 'CO_PRESENT'
                      ? 'bg-[#4A6B5D] text-white'
                      : 'text-[#55606B] hover:text-[#1E242B]'
                  }`}
                >
                  <Users className="w-3 h-3" aria-hidden="true" />
                  <span className="sm:hidden">Side-by-Side</span>
                  <span className="hidden sm:inline">Co-Present Side-by-Side</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSeedDemoCouple}
                className="px-2.5 py-1 rounded-lg bg-white border border-[#C8D9CF] text-[#385347] font-medium hover:bg-[#EEF4F0] whitespace-nowrap"
              >
                Reset Demo Couple
              </button>
              <button
                type="button"
                onClick={handleResetFreshSolo}
                className="px-2.5 py-1 rounded-lg bg-white border border-[#E6E1D8] text-[#55606B] hover:text-[#1E242B] inline-flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Fresh Solo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('FIREBASE');
                  setPerspective('PARTNER_A');
                }}
                className="px-2.5 py-1 rounded-lg bg-[#4A6B5D] text-white font-medium hover:bg-[#385347] whitespace-nowrap"
              >
                Sign In with Google
              </button>
              <span className="hidden xl:inline-flex items-center gap-1 text-[11px] font-mono text-[#55606B]">
                <Database className="w-3 h-3" aria-hidden="true" />
                <span>Local Sandbox</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Primary Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="sticky top-0 z-30 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-[#E6E1D8]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              if (perspective === 'CO_PRESENT') setPerspective('PARTNER_A');
              setActiveTab('home');
            }}
            className="font-editorial text-2xl font-medium tracking-tight text-[#1E242B] whitespace-nowrap shrink-0"
          >
            Attune
          </button>

          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium"
            aria-label="Primary workspaces"
          >
            {NAV_ITEMS.map((item) => {
              const isCurrent = activeTab === item.id;
              const disabledInCoPresent =
                perspective === 'CO_PRESENT' && item.id !== 'mediation';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (disabledInCoPresent) {
                      setPerspective('PARTNER_A');
                    }
                    setActiveTab(item.id);
                  }}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    isCurrent
                      ? 'border-[#4A6B5D] text-[#1E242B]'
                      : 'border-transparent text-[#55606B] hover:text-[#1E242B]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setQuickHideActive(true)}
              aria-label="Quick Hide to neutral reflection screen (Escape key)"
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#E6E1D8] bg-white text-xs font-medium text-[#1E242B] hover:bg-[#EEF2F7] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <EyeOff className="w-3.5 h-3.5 text-[#334155]" aria-hidden="true" />
              <span>Quick Hide</span>
            </button>
          </div>
        </div>
      </header>

      {noticeBanner && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4" role="status">
          <div className="bg-[#EEF4F0] border border-[#C8D9CF] rounded-xl px-4 py-2.5 text-xs font-medium text-[#385347]">
            {noticeBanner}
          </div>
        </div>
      )}

      {cloudInitError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4" role="alert">
          <div className="bg-[#FBF1F1] border border-[#E7C8C8] rounded-xl px-4 py-3 text-xs text-[#8C3B3B]">
            Cloud sync note: {cloudInitError}
          </div>
        </div>
      )}

      {/* Main Content Canvas */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {!snapshot || !auditLedger ? (
          <div className="py-16 text-center text-sm text-[#55606B]">
            Loading your private vault...
          </div>
        ) : activeTab === 'home' && perspective !== 'CO_PRESENT' ? (
          <CalmWeekHome
            snapshot={snapshot}
            onSaveRitual={async (ritual: PositiveRitual) => {
              await repo.upsertPositiveRitual(activeUserId, ritual);
              await afterMutation();
            }}
            onAnswerMicroCheckIn={async (id, answer) => {
              await repo.answerMicroCheckIn(activeUserId, id, answer);
              await afterMutation();
            }}
            onNavigate={(tab, threadId) => {
              if (threadId) setFocusedThreadId(threadId);
              setActiveTab(tab);
            }}
          />
        ) : activeTab === 'mediation' || perspective === 'CO_PRESENT' ? (
          <MediationWorkspace
            snapshot={snapshot}
            perspective={perspective}
            initialThreadId={focusedThreadId}
            onSaveThread={async (thread: ConflictThread) => {
              await repo.upsertConflictThread(activeUserId, thread);
              await afterMutation();
            }}
            onSaveRawVent={async (vent: RawPrivateVent) => {
              await repo.saveRawPrivateVent(activeUserId, vent);
              await afterMutation();
            }}
            onSaveSharedTurn={async (turn: CuratedSharedTurn) => {
              await repo.upsertCuratedSharedTurn(activeUserId, turn);
              await afterMutation();
            }}
            onSaveMediatorInsight={async (insight: SharedMediatorInsight) => {
              await repo.upsertMediatorInsight(activeUserId, insight);
              await afterMutation();
            }}
            onTriggerQuickHide={() => setQuickHideActive(true)}
          />
        ) : activeTab === 'coach' ? (
          <CoachAndIntakeWorkspace
            snapshot={snapshot}
            onAppendChat={async (msg: PrivateChatMessage) => {
              await repo.appendPrivateChat(activeUserId, msg);
              await afterMutation();
            }}
            onUpsertVaultItem={async (item: PrivateVaultItem) => {
              await repo.upsertVaultItem(activeUserId, item);
              await afterMutation();
            }}
            onUpsertManualCard={async (card: SharedManualCard) => {
              await repo.upsertManualCard(activeUserId, card);
              await afterMutation();
            }}
            onUpdateDirectness={async (level: number) => {
              await repo.updateCoachingDirectness(activeUserId, level);
              await afterMutation();
            }}
            onMarkIntakeCompleted={async () => {
              await repo.markIntakeCompleted(activeUserId);
              await afterMutation();
            }}
            onJoinOrCreateCouple={async (name, code) => {
              await repo.createOrJoinCoupleByCode(activeUserId, name, code);
              await afterMutation();
            }}
            onGenerateNewInviteCode={
              isLiveCloudMode && firestoreRepo.createFreshCoupleInvite
                ? async () => {
                    await firestoreRepo.createFreshCoupleInvite(
                      activeUserId,
                      snapshot.viewer.displayName
                    );
                    showNotice(
                      'Generated a fresh 6-character couple invite code.'
                    );
                  }
                : undefined
            }
          />
        ) : activeTab === 'profiles' ? (
          <ProfilesWorkspace
            snapshot={snapshot}
            onUpdateDirectness={async (level) => {
              await repo.updateCoachingDirectness(activeUserId, level);
              await afterMutation();
            }}
            onUpsertVaultItem={async (item) => {
              await repo.upsertVaultItem(activeUserId, item);
              await afterMutation();
            }}
            onDeleteVaultItem={async (itemId) => {
              await repo.softDeleteVaultItemAsOverridden(activeUserId, itemId);
              await afterMutation();
            }}
            onGraduateVaultItem={async (itemId) => {
              await repo.graduateVaultItem(activeUserId, itemId);
              await afterMutation();
            }}
            onUpsertManualCard={async (card) => {
              await repo.upsertManualCard(activeUserId, card);
              await afterMutation();
            }}
            onDeleteManualCard={async (cardId) => {
              await repo.deleteManualCard(activeUserId, cardId);
              await afterMutation();
            }}
            onSubmitProposal={async (observation) => {
              if (!snapshot.partner || !snapshot.coupleLink) return;
              await repo.submitPartnerProposal(activeUserId, {
                id: `proposal_${Date.now()}`,
                coupleId: snapshot.coupleLink.id,
                proposerId: activeUserId,
                recipientId: snapshot.partner.id,
                proposedObservation: observation,
                status: 'PENDING',
                createdAt: new Date().toISOString(),
              });
              await afterMutation();
            }}
            onResolveProposal={async (proposalId, decision, edited) => {
              await repo.resolvePartnerProposal(
                activeUserId,
                proposalId,
                decision,
                edited
              );
              await afterMutation();
            }}
          />
        ) : (
          <AuditAndSafetyWorkspace
            ledger={auditLedger}
            viewerName={snapshot.viewer.displayName}
            storageAdapterName={
              isLiveCloudMode
                ? 'Cloud Firestore (Hardened Security Rules)'
                : 'Isolated Local Vault (Demo Sandbox)'
            }
            isLiveCloudMode={isLiveCloudMode}
            onUnlinkPartner={async () => {
              await repo.unlinkCouple(activeUserId);
              await afterMutation();
            }}
            onRelinkDemoCouple={
              !isLiveCloudMode
                ? async () => {
                    await demoRepo.relinkDemoCouple();
                    await afterMutation();
                  }
                : undefined
            }
            onGenerateNewInviteCode={
              isLiveCloudMode
                ? async () => {
                    await firestoreRepo.createFreshCoupleInvite(
                      activeUserId,
                      snapshot.viewer.displayName
                    );
                  }
                : undefined
            }
            onExportData={handleExportUserData}
            onWipeHistory={async (scope) => {
              await repo.wipeHistory(activeUserId, scope);
              await afterMutation();
            }}
            onTriggerQuickHide={() => setQuickHideActive(true)}
          />
        )}
      </main>

      {/* Mobile Thumb-Friendly Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E6E1D8] grid grid-cols-5 h-14"
        aria-label="Mobile workspace navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isCurrent = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (perspective === 'CO_PRESENT' && item.id !== 'mediation') {
                  setPerspective('PARTNER_A');
                }
                setActiveTab(item.id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                isCurrent ? 'text-[#4A6B5D]' : 'text-[#55606B]'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AttuneShell />
    </ErrorBoundary>
  );
}
