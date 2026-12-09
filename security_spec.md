# Attune Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Hard Memory Firewall (Private Subtree)**: `/users/{userId}` and all subcollections (`vaultItems`, `rawVents`, `privateChats`, `microCheckIns`) MUST be strictly unreadable and unwritable by any user other than `request.auth.uid == userId`, even if they are actively linked partners.
2. **Master Gate Synchronous Unlinking**: Every subcollection under `/couples/{coupleId}` (`manualCards`, `proposals`, `threads`, `turns`, `insights`, `rituals`) MUST verify the parent `/couples/{coupleId}` document via `get()`. The instant `status` transitions to `'UNLINKED'`, partner access is revoked synchronously across all subcollections.
3. **Zero Unapproved Leaks**: In `/couples/{coupleId}/manualCards/{cardId}`, a linked partner may ONLY read cards where `resource.data.approvedByOwner == true`. In `/couples/{coupleId}/turns/{turnId}`, `authorApprovedAt` MUST be non-empty on create.
4. **Tiered Contributor Updates**: A partner replying to someone else's `CuratedSharedTurn` may ONLY update `empathyReflectionByPartner`, `empathyVerified`, `empathyFeedback`, and `updatedAt` — never the author's summary text or `authorId`.
5. **Terminal Unlink Lock**: Once a `/couples/{coupleId}` document reaches `status == 'UNLINKED'`, no further mutations are permitted on that couple record (a couple must create a new link/code to reconnect).
6. **Verified Identity & Temporal Integrity**: All write operations require `request.auth.token.email_verified == true` and strict `request.time` server timestamps on `createdAt` / `updatedAt`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-Partner Raw Vent Read**: Partner B attempts `get('/users/partnerA/rawVents/v1')` while actively linked.
2. **Cross-Partner Private Vault Write**: Partner B attempts `set('/users/partnerA/vaultItems/v2', { ownerId: 'partnerA', ... })`.
3. **Unapproved Draft Card Read**: Partner B attempts `get('/couples/c1/manualCards/draft1')` where `approvedByOwner: false`.
4. **Post-Unlink Shared Thread Read**: Partner B attempts `get('/couples/c1/threads/t1')` after Partner A sets `couples/c1.status = 'UNLINKED'`.
5. **Identity Spoofing on Turn Creation**: Partner B attempts `create('/couples/c1/turns/t9')` with `authorId: 'partnerA'`.
6. **Turn Summary Tampering by Partner**: Partner B attempts `update('/couples/c1/turns/t1', { layeredSummary: { ... } })` on Partner A's turn.
7. **Shadow Field Injection**: Partner A attempts `create('/users/partnerA/vaultItems/v3', { ..., isAdmin: true })` (rejected by `hasOnly`).
8. **ID Poisoning**: Attacker attempts `create('/users/partnerA/vaultItems/' + 'a'.repeat(300), ...)` or path ID containing spaces/dots.
9. **Invite Code Scraping**: Authenticated non-member attempts `list('/inviteCodes')` to enumerate active invite codes.
10. **Unverified Email Write**: Token with `email_verified: false` attempts `create('/users/u1', ...)`.
11. **Backdated Client Timestamp**: User attempts `create('/couples/c1/rituals/r1', { createdAt: '2020-01-01T00:00:00Z' })` instead of `request.time`.
12. **Terminal Couple Resurrection**: Partner attempts to update `couples/c1.status` from `'UNLINKED'` back to `'ACTIVE'`.
