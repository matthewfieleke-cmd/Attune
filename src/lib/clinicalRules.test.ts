import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDecayedConfidence,
  computeDeterministicThemeEmbedding,
  detectPerpetualDynamic,
  detectSensitiveDisclosureReinsertion,
  findTriggeredOverriddenTraits,
  isReadyForGrowthGraduation,
} from './clinicalRules';
import {
  createDemoCoupleState,
  DEMO_PARTNER_A_ID,
  DEMO_PARTNER_B_ID,
} from './demoSeed';
import {
  IsolatedLocalVaultRepository,
  type KeyValueStore,
} from '../storage/IsolatedLocalVaultRepository';

class InMemoryStore implements KeyValueStore {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

test('exponential recency decay halves weight at half-life and flags graduation', () => {
  const now = new Date('2026-12-08T00:00:00Z');
  const fortyFiveDaysAgo = new Date(
    now.getTime() - 45 * 24 * 60 * 60 * 1000
  ).toISOString();

  const decayed = computeDecayedConfidence(0.8, fortyFiveDaysAgo, now, 45);
  assert.ok(Math.abs(decayed - 0.4) < 0.01, `Expected ~0.40, got ${decayed}`);

  const ready = isReadyForGrowthGraduation(
    {
      id: 'v1',
      ownerId: DEMO_PARTNER_A_ID,
      category: 'BLIND_SPOT',
      title: 'Old habit',
      content: 'Details',
      confidenceWeight: 0.8,
      lastReinforcedAt: fortyFiveDaysAgo,
      deletedByUser: false,
    },
    now
  );
  assert.equal(ready, true);
});

test('perpetual IBCT auto-detection triggers when 2+ prior threads share theme tags', () => {
  const demo = createDemoCoupleState();
  const tags = ['alone-time', 'extended-family', 'social-battery'];
  const emb = computeDeterministicThemeEmbedding(tags, 'Sunday Family Visits');
  const result = detectPerpetualDynamic(
    'thread_active_ibct',
    tags,
    emb,
    demo.conflictThreads
  );

  assert.equal(result.isPerpetual, true);
  assert.ok(result.matchingThreadIds.length >= 2);
  assert.ok(result.reason && result.reason.includes('IBCT'));
});

test('pedagogical pushback detects recurrence of user-deleted blind spot', () => {
  const demo = createDemoCoupleState();
  const mayaOverridden = demo.privateVaultItems.filter(
    (i) => i.ownerId === DEMO_PARTNER_A_ID && i.category === 'OVERRIDDEN_TRAIT'
  );
  const triggered = findTriggeredOverriddenTraits(
    'I texted five times and kept asking why won\'t you answer me right now!',
    mayaOverridden
  );
  assert.equal(triggered.length, 1);
  assert.equal(triggered[0].id, 'vault_maya_overridden_1');
});

test('AMBER retaliation-risk guard flags re-inserted sensitive disclosures', () => {
  const greenCheck = detectSensitiveDisclosureReinsertion(
    'My therapist said I should think about leaving you.',
    'GREEN'
  );
  assert.equal(greenCheck.hasRisk, false);

  const amberCheck = detectSensitiveDisclosureReinsertion(
    'My therapist said I should think about leaving you if you demand my password.',
    'AMBER'
  );
  assert.equal(amberCheck.hasRisk, true);
  assert.ok(amberCheck.warnings.length >= 2);
});

test('IsolatedLocalVaultRepository strictly enforces hard memory firewall and 1-tap unlink', async () => {
  const repo = new IsolatedLocalVaultRepository(new InMemoryStore());
  await repo.seedState(createDemoCoupleState());

  const mayaSnap = await repo.getScopedSnapshot(DEMO_PARTNER_A_ID);
  const jordanSnap = await repo.getScopedSnapshot(DEMO_PARTNER_B_ID);

  // Firewall check 1: Zero cross-partner private vault items
  assert.ok(mayaSnap.ownVaultItems.every((i) => i.ownerId === DEMO_PARTNER_A_ID));
  assert.ok(jordanSnap.ownVaultItems.every((i) => i.ownerId === DEMO_PARTNER_B_ID));

  // Firewall check 2: Zero cross-partner raw private vents
  assert.ok(mayaSnap.ownRawVents.every((v) => v.ownerId === DEMO_PARTNER_A_ID));
  assert.ok(jordanSnap.ownRawVents.every((v) => v.ownerId === DEMO_PARTNER_B_ID));

  // Firewall check 3: Draft manual card of Maya is NEVER visible to Jordan
  assert.ok(
    mayaSnap.ownManualCards.some((c) => c.id === 'manual_maya_draft' && !c.approvedByOwner)
  );
  assert.ok(
    !jordanSnap.partnerApprovedManualCards.some((c) => c.id === 'manual_maya_draft')
  );

  // Firewall check 4: Unapproved shared turn stays invisible to partner until author signs off
  await repo.upsertCuratedSharedTurn(DEMO_PARTNER_A_ID, {
    id: 'turn_unapproved_draft',
    threadId: 'thread_active_ibct',
    coupleId: mayaSnap.coupleLink?.id ?? null,
    authorId: DEMO_PARTNER_A_ID,
    turnNumber: 99,
    layeredSummary: {
      steelMannedContext: 'Draft context',
      vulnerableFeelingsAndNeed: 'Draft need',
      sharedValueUnderneath: 'Draft value',
    },
    requiresEmpathyGate: true,
    empathyReflectionByPartner: null,
    empathyVerified: false,
    authorApprovedAt: null,
    createdAt: new Date().toISOString(),
  });

  const jordanAfterDraft = await repo.getScopedSnapshot(DEMO_PARTNER_B_ID);
  assert.ok(
    !jordanAfterDraft.visibleSharedTurns.some((t) => t.id === 'turn_unapproved_draft')
  );

  // 1-Tap Unlink: Immediately revokes partner visibility while preserving own private vault
  await repo.unlinkCouple(DEMO_PARTNER_A_ID);
  const mayaAfterUnlink = await repo.getScopedSnapshot(DEMO_PARTNER_A_ID);
  const jordanAfterUnlink = await repo.getScopedSnapshot(DEMO_PARTNER_B_ID);

  assert.equal(mayaAfterUnlink.coupleLink?.status, 'UNLINKED');
  assert.equal(mayaAfterUnlink.partnerApprovedManualCards.length, 0);
  assert.equal(jordanAfterUnlink.partnerApprovedManualCards.length, 0);
  // Private vaults remain intact!
  assert.ok(mayaAfterUnlink.ownVaultItems.length > 0);
  assert.ok(jordanAfterUnlink.ownVaultItems.length > 0);
});
