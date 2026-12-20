# Security Specification (Payload-First Security TDD)

## 1. Data Invariants

1. **Identity Isolation**: Every `/users/{userId}` and `/users/{userId}/private/profile` document belongs strictly to `request.auth.uid == userId`. No user can read, list, create, update, or delete another user's profile or email.
2. **Verified Write Authority**: All standard write operations require an authenticated session with `request.auth.token.email_verified == true`.
3. **Complaint Ownership & Immutability**: Every `/complaints/{complaintId}` document must declare `ownerId == request.auth.uid` on creation, start in `status == 'Pending'` with empty `staffNotes` and `resolutionSummary`, and never allow clients to alter `ownerId`, `complaintId`, `status`, `staffNotes`, `resolutionSummary`, `createdAt`, or `dateSubmitted`.
4. **Master Gate on Subcollection**: Every `/complaints/{complaintId}/events/{eventId}` write/read verifies the parent `/complaints/{complaintId}` document exists and belongs to `request.auth.uid`.
5. **No Blanket Queries**: `allow list` on `/complaints` requires `resource.data.ownerId == request.auth.uid`; `allow list` on `/users` is denied.
6. **Strict Schema & Bounds**: Every document enforces exact allowed/required keys, valid ID regex (`^[a-zA-Z0-9_\-]+$`), string length limits, enum membership, and `request.time` server timestamps.
7. **Terminal State Locking**: Once a complaint reaches `Resolved`, `Closed`, or `Rejected`, no further client updates are allowed.

## 2. The "Dirty Dozen" Attack Payloads

1. **Unauthenticated read on `/complaints/CMP-1001`** → Denied (no auth).
2. **Cross-user `get` on `/users/victimUid/private/profile`** → Denied (`userId != auth.uid`).
3. **Blanket `list` on `/complaints` without `where('ownerId', '==', uid)`** → Denied (`resource.data.ownerId == auth.uid`).
4. **Spoofed `ownerId` on complaint create** (`{ ownerId: "otherUser", ... }`) → Denied (`incoming().ownerId == auth.uid`).
5. **Self-resolved complaint on create** (`{ status: "Resolved", ... }`) → Denied (`status == 'Pending'`).
6. **Shadow / ghost field injection** (`{ ..., isAdmin: true, verified: true }`) → Denied (`hasOnly(...)` key check).
7. **Unverified email write** (`email_verified: false` token creating complaint) → Denied (`email_verified == true`).
8. **Invalid / oversized path ID** (`/complaints/../../evil` or 200-char ID) → Denied (`isValidId` + `^CMP-[0-9]+$`).
9. **Client-forged timestamp** (`createdAt: new Date('2020-01-01')`) → Denied (`createdAt == request.time`).
10. **Status escalation via update** (owner updating `{ status: "Resolved" }` or `{ staffNotes: "Approved" }`) → Denied (action-based `affectedKeys().hasOnly(...)`).
11. **Value poisoning on allowed field** (owner setting `orderNumber` to 50KB string or number) → Denied (`isValidComplaint` size/type checks).
12. **Orphaned event creation** (creating `/complaints/CMP-9999/events/evt-1` when parent does not exist or belongs to another user) → Denied (`exists()`/`get()` Master Gate).

## 3. Verification Checklist

- [ ] Default-deny catch-all at top of `/databases/{database}/documents`.
- [ ] Zero `incoming()` / `request.resource` calls inside `allow read` or `allow delete`.
- [ ] Zero `isSignedIn()` blanket reads on PII or complaint collections.
- [ ] `isValidComplaint` called on both `create` and `update`.
- [ ] ESLint (`@firebase/eslint-plugin-security-rules`) passes with 0 errors.
