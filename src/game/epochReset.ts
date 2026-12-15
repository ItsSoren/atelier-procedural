// One-time Mega Push Epoch Reset for all game account data before initializing stores.
// Ensures all pre-push test saves and synced Firebase account caches start clean.

const MEGA_PUSH_EPOCH_KEY = 'mg_mega_push_epoch_v4';

const ACCOUNT_DATA_KEYS_TO_RESET = [
  'hyperplan_monolith_career_v1',
  'hyperplan_monolith_codex_v2',
  'magic_geometry_progression_v3',
  'magic_geometry_progression_v2',
  'magic_geometry_progression_v1',
  'hyperplan_merits_v1',
  'magic_geometry_weapon_tree_v1',
  'mg_leaderboard_shared_v2',
  'mg_last_sync_hash_v2',
  'mg_leaderboard_shared_v3',
  'mg_last_sync_hash_v3',
  'mg_leaderboard_shared_v4',
  'mg_last_sync_hash_v4',
  'mg_cd_board_refresh_ts',
  'mg_cd_cloud_sync_ts',
  'mg_cd_rooms_refresh_ts',
  'mg_cd_create_room_ts',
];

export function runMegaPushEpochResetOnce(): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    if (localStorage.getItem(MEGA_PUSH_EPOCH_KEY) === '1') return;
    for (const key of ACCOUNT_DATA_KEYS_TO_RESET) {
      localStorage.removeItem(key);
    }
    localStorage.setItem(MEGA_PUSH_EPOCH_KEY, '1');
  } catch {
    // Ignore storage access errors
  }
}
