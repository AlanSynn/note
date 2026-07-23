// Pure merge logic for Scratchpad sync. No storage / no side effects / no time —
// everything is a function of its inputs (callers pass `now`). Extracted so the
// LWW + tombstone rules are unit-testable in isolation.
//
//   local  : { [path]: content }           current Scratchpad snapshot
//   state  : { base, mtimes, tombstones }  last-synced bookkeeping
//   remote : { notes?, deleted? } | null    payload pulled from the transport
//   now    : ms timestamp

export const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// Returns the work to apply locally + the updated mtimes/tombstones. Does NOT
// touch storage — the caller applies writes (so it can guard change events).
export function planReconcile(local, state, remote, now) {
  const base = state.base || {};
  const mtimes = { ...(state.mtimes || {}) };
  const tombstones = { ...(state.tombstones || {}) };

  // 1. Local changes since the last synced base → stamp now (LWW on mtime).
  for (const [path, content] of Object.entries(local)) {
    if (base[path] !== content) mtimes[path] = Math.max(mtimes[path] || 0, now);
  }
  // Notes with no mtime yet (e.g. first sync of a pre-existing note) → now.
  for (const path of Object.keys(local)) if (!(path in mtimes)) mtimes[path] = now;

  // 2. Locally deleted (were in base, gone now) → tombstone.
  for (const path of Object.keys(base)) {
    if (!(path in local)) {
      tombstones[path] = Math.max(tombstones[path] || 0, now);
      delete mtimes[path];
    }
  }

  const writes = [];
  const deletes = [];

  // 3. Merge remote notes (last-write-wins on mtime).
  // NOTE (documented limitation): a remote note whose mtime beats the local
  // mtime is adopted even if a tombstone exists for it — so a delete on one
  // device can be transiently undone by a peer that hasn't yet synced that
  // deletion. It self-heals once every device pulls the tombstone (step 4) and
  // stops carrying the note. Hardening this (step 3 tombstone-aware) is left
  // out deliberately to keep the rule plain last-write-wins.
  if (remote && remote.notes) {
    for (const [path, entry] of Object.entries(remote.notes)) {
      const rm = entry?.m || 0;
      const lm = mtimes[path] || 0;
      if (rm > lm) {
        writes.push({ path, content: entry.c });
        mtimes[path] = rm;
      }
    }
  }
  // 4. Merge remote deletions.
  if (remote && remote.deleted) {
    for (const [path, dm] of Object.entries(remote.deleted)) {
      const lm = mtimes[path] || 0;
      if (dm > lm) {
        deletes.push(path);
        tombstones[path] = dm;
        delete mtimes[path];
      }
    }
  }

  // 5. Prune old tombstones.
  for (const [path, t] of Object.entries(tombstones)) {
    if (now - t > TOMBSTONE_TTL_MS) delete tombstones[path];
  }

  return { writes, deletes, mtimes, tombstones };
}

// Build the outgoing payload from the (post-apply) local snapshot.
export function buildPayload(local, mtimes, tombstones, now) {
  const notes = {};
  for (const [path, content] of Object.entries(local)) {
    if (tombstones[path] && tombstones[path] > (mtimes[path] || 0)) continue; // deletion wins
    notes[path] = { c: content, m: mtimes[path] || now };
  }
  return { v: 1, notes, deleted: tombstones };
}
