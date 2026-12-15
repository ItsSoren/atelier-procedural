# Security Specification (Phase 0)

## 1. Entities & Access Matrix

- **`/users/{userId}` (`UserProfile`)**:
  - Contains PII (`email`).
  - Access: `get` strictly if `isOwner(userId)`. `list` is explicitly denied (`false`) to prevent user enumeration/email scraping.
  - Writes (`create`/`update`): Owner-only (`isOwner(userId)` + `emailVerified()`), strict schema allowlist, bounded string lengths, numeric ranges, immutable `uid` & `createdAt`, server timestamp enforcement (`request.time`).
- **`/leaderboard/{userId}` (`LeaderboardEntry`)**:
  - Zero-PII public record (`uid`, `displayName`, visual skin IDs, aggregate career stats). No `email`, no `photoURL`.
  - Access: `get` if `isSignedIn()`. `list` if `isSignedIn() && request.query.limit <= 50` (bounded top-N queries, protecting Spark free tier quota and preventing bulk scraping).
  - Writes (`create`/`update`): Owner-only (`isOwner(userId)` + `emailVerified()`), strict allowlist, string length caps, realistic stat sanity bounds, immutable `uid` & `createdAt`, `request.time` timestamps.
- **`/rooms/{roomId}` (`V2MultiplayerRoom`)**:
  - Zero-PII V2 co-op lobby index keyed by a strict **6-digit numeric code** (`^[0-9]{6}$`), pointing to a dedicated TurboWarp WebSocket channel (`twChannelId`).
  - Supports `visibility` (`'public'` | `'private'`) and `maxPlayers` (`2..9`).
  - Access:
    - `get`: `isSignedIn() && isValidRoomCode(roomId)` (allows joining private rooms only by knowing the exact 6-digit code).
    - `list`: `isSignedIn() && request.query.limit <= 20 && resource.data.visibility == 'public'` (mathematically blocks private room enumeration/scraping).
  - Writes: `create` requires `isSignedIn() && emailVerified() && hostUid == request.auth.uid && status == 'open'`; `update` restricted to `resource.data.hostUid == request.auth.uid` and blocked once `status == 'closed'`; `delete` restricted to `resource.data.hostUid == request.auth.uid`.
- **`/rooms/{roomId}/members/{userId}` (`V2RoomMember`)**:
  - Co-op squad slot assignment (1..9), chosen in-game pseudo (2..18 chars), skin/energy palette IDs, and ready flag.
  - Access: `get` if `isSignedIn() && isValidRoomCode(roomId) && isValidId(userId)`; `list` if `isSignedIn() && isValidRoomCode(roomId) && request.query.limit <= 9 && resource.data.roomId == roomId`.
  - Writes: `create`/`update` restricted to `isOwner(userId) && emailVerified()` with Master Gate checks (`exists(/rooms/{roomId})`, parent not `'closed'`, `slot <= parent.maxPlayers`); `delete` allowed by member owner or room host.
- **`/test/connection`**:
  - Read-only (`get: if true`, `list: if false`, writes denied) for startup connectivity verification.

## 2. Eight Pillars Mapping & Adversarial Safeguards

1. **Master Gate**: `/rooms/{roomId}/members/{userId}` verifies parent `/rooms/{roomId}` existence, non-closed status, and `slot <= maxPlayers`.
2. **Anti-Update-Gap**: Standalone `isValidUserProfile`, `isValidLeaderboardEntry`, `isValidRoom`, and `isValidRoomMember` helpers run on both `create` and `update`, paired with strict `affectedKeys().hasOnly(...)` allowlists.
3. **Path Variable Hardening**: `isValidId` on user/leaderboard/member IDs and `isValidRoomCode` (`^[0-9]{6}$`) on room IDs.
4. **Tiered Identity & Terminal Lock**: Host controls `/rooms/{roomId}` metadata; members only mutate their own `/members/{uid}` doc; closed rooms cannot be reopened or mutated.
5. **Email Verification Gate**: All writes require `request.auth.token.email_verified == true`.
6. **PII Isolation**: `email` lives exclusively inside owner-only `/users/{userId}`.
7. **Secure List Queries**: `leaderboard` bounded `<= 50`, `rooms` enforces `visibility == 'public' && limit <= 20`, `members` enforces `roomId` match and `limit <= 9`.
8. **Timestamp Integrity & Fail-Closed**: `request.time` enforced on `createdAt`/`updatedAt`/`joinedAt`, catch-all `allow read, write: if false;` closes all other paths.
