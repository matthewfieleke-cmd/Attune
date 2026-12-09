import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('Pillar 1: Global default-deny catch-all exists and no wildcard allow true', () => {
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.equal(/allow\s+(read|write|get|list|create|update|delete)\s*:\s*if\s+true/.test(rulesText), false);
});

test('Hard Memory Firewall: Private user subcollections enforce strict request.auth.uid == userId', () => {
  assert.match(rulesText, /match \/users\/\{userId\}/);
  for (const sub of ['vaultItems', 'rawVents', 'privateChats', 'microCheckIns']) {
    assert.match(
      rulesText,
      new RegExp(`match \\/${sub}\\/\\{[a-zA-Z]+\\}[\\s\\S]*?isOwner\\(userId\\)`),
      `Expected strict isOwner(userId) on /users/{userId}/${sub}`
    );
  }
  // Users collection must NEVER allow list (prevents user enumeration)
  const usersHeader = rulesText.slice(
    rulesText.indexOf('match /users/{userId}'),
    rulesText.indexOf('match /vaultItems/{itemId}')
  );
  assert.equal(/allow list/.test(usersHeader), false);
});

test('Zero Enumeration on /inviteCodes and /couples', () => {
  const inviteBlock = rulesText.slice(
    rulesText.indexOf('match /inviteCodes/{code}'),
    rulesText.indexOf('match /couples/{coupleId}')
  );
  assert.match(inviteBlock, /allow list: if false;/);

  const coupleHeader = rulesText.slice(
    rulesText.indexOf('match /couples/{coupleId}'),
    rulesText.indexOf('match /manualCards/{cardId}')
  );
  assert.match(coupleHeader, /allow list: if false;/);
  assert.match(coupleHeader, /existing\(\)\.status != 'UNLINKED'/);
});

test('Author Signature & Proposal Consent Invariants enforced on shared collections', () => {
  const turnsBlock = rulesText.slice(
    rulesText.indexOf('match /turns/{turnId}'),
    rulesText.indexOf('match /insights/{threadId}')
  );
  assert.match(turnsBlock, /incoming\(\)\.authorId == request\.auth\.uid/);
  assert.match(turnsBlock, /hasOnly\(\['empathyReflectionByPartner', 'empathyVerified', 'empathyFeedback', 'updatedAt'\]\)/);

  const proposalsBlock = rulesText.slice(
    rulesText.indexOf('match /proposals/{proposalId}'),
    rulesText.indexOf('match /threads/{threadId}')
  );
  assert.match(proposalsBlock, /existing\(\)\.recipientId == request\.auth\.uid/);
  assert.match(proposalsBlock, /existing\(\)\.status == 'PENDING'/);
});

test('Blueprint covers all 13 Attune Firestore entities and paths', () => {
  assert.ok(Object.keys(blueprint.entities).length >= 13);
  assert.ok(Object.keys(blueprint.firestore).length >= 13);
  assert.ok(blueprint.firestore['/users/{userId}/rawVents/{ventId}']);
  assert.ok(blueprint.firestore['/couples/{coupleId}/turns/{turnId}']);
  assert.ok(blueprint.firestore['/inviteCodes/{code}']);
});
