# Library Index: what is indexed, per folder; analyze or reindex one folder

Status: reviewed (Opus, 2027-01-02); review findings folded in below.
Base: origin/release-0.56.0 (95402afd).

## Problem

A folder reads "Fully indexed" (IndexPopover `indexTitle`, `catalog.tip.whole`)
and its ring closes (`catalogModel.phases`/`overallFraction`: finding + reading
only) once the scan and header read finish. On the SSD that is ~2,300
photos/s. Smart search analysis (CLIP, which keyword suggestions, Smart
search and Books use) runs at ~17 photos/min and is in neither. In the user's
index the 27th Dec folder (3,818 photos, variants 70,966-74,784 of 120,023)
has 0 analyses while the analysis cursor is near variant 11,349: about 2.5
days away, and nothing can move it up. `pending_analyses` walks
`ORDER BY v.id`, i.e. the order photos entered the index, so the newest
shoots wait longest.

## What changes for the user

1. **One ring per kind of work, in its own color**, concentric around the
   folder icon: File details (the current ring, accent), Smart search
   (second color), Faces (third, only while Faces is on). A ring shows only
   while its work is unfinished for that folder; the icon is solid when all
   are done. A waiting or paused ring is dimmed.
2. **Hover** names each ring: "File details: done · Smart search: 0 of 3,818,
   waiting · Faces: off".
3. **Per-folder statistics** in the folder's Library Index popover
   (including a subfolder of an indexed source, today "Fully indexed, as part
   of X"): a row per feature with done / total, failed (with Try again), and
   the actions below. Counts cover the folder and its subfolders.
4. **Analyze this folder now**: the folder's photos go to the front of Smart
   search (and Faces when on, via the existing `faces_scan_folder`). Kept
   across restarts until done; several folders queue in the order asked.
5. **Reindex this folder**: reads the file details of that folder's photos
   again (today only a whole source can be reindexed).
6. **Newest photos first**: background analysis goes by capture time,
   newest first.
7. Not in this change: skipping the same photos indexed twice (NAS and its
   SSD copy); thumbnails and Auto Cull measurements (evictable caches, not
   index state).

## Backend

### Counts: `catalog_folder_features(source_id, rel) -> FolderFeatures`

Async command, `spawn_blocking`, read-only connection (`CatalogIndex.db.read()`).
For the subtree `rel`: `dirs.rel_path = rel OR (rel_path >= rel||'/' AND
rel_path < rel||'0')` (BINARY collation: a range, not LIKE); `rel = ''` is the
whole source.

- `photos`: present, non-video photos.
- `details`: finished per `catalog_meta_job::coverage` (meta_state 1|4 read, 3/5 unparsed also finished).
- `search_total`: variants of those photos that analysis would take
  (same conditions as `pending_analysis_from!` minus the analysis join).
- `search_done`: those with an `edited` analysis at the current
  ANALYSIS_VERSION/MODEL_VERSION.
- `search_failed`: current `render_failures`, both `fe` (edited) and `fo`
  (original), with the app_version and retry-window conditions, so
  done + failed + waiting = total.
- `search_unfound`: photos with no variant yet (discovery has not reached
  them): "not yet found by Smart search".
- `search_blocked`: why the folder is not analyzed locally, if so:
  outside the library selection or hidden (`selected()`, per path: may be
  part of the subtree), excluded or Accelerator (`is_blocked_path`), another
  provider owns it (morfPhoto: also every network mount; Immich: metadata
  only), providers not yet resolved, share unmounted, analysis paused, model
  not installed. Computed from the folder's root path in Rust, not by SQL.
- `faces`: `Option<{done, total}>`, None while Faces is off; `done` from a
  path-range count on faces.sqlite `photos` (PK path), as `stale_under` does,
  current model and non-empty fingerprint. Separate DB, separate read; no
  lock held across the two.
- `queued`: whether the folder is in the priority list, and its place.

One SQL statement per DB, grouped; indexes used: `dirs` unique
(source_id, rel_path), `photos_dir`, `variants_photo`, `edited_analysis_key`.
For the folder tree: a separate `catalog_tree_features(source_id, rels)`
with its own short-lived cache (TTL ~30 s), not `TreeNode`, whose cache and
generation follow `db.shape()` and would freeze the rings. Accelerator
sources get a "served by the Accelerator" state, no counts. (Measure on the user's 120k copy; budget
< 50 ms per call.)

### Newest first (done in commit 1)

Measured on the user's copy: 90,512 of 120,023 variants have no
`capture_time_ns` (it is written by analysis's own metadata refresh), so the
key is the photo's: `IFNULL(p.taken_at, p.mtime_ns/1000000000)`
(`catalog_db::NEWEST_KEY`). Index `photos_newest` on that expression,
`WHERE status='present'`, made by `ensure_indexes` at open with IF NOT
EXISTS, not a LADDER step: the schema version stays 3, so 0.55 still opens the
catalog. Build 0.24 s on 120k photos; a page 4 ms (was ~0.3 s CPU sorting).
Keyset `(key, p.id, v.id) < (?1, ?7, ?8)` with `AnalysisCursor`.
`pending_analysis_from!` takes the cursor predicate; `pending_analysis_paths`
and `count_backlog` keep `v.id>?1` id paging. When `MAX(variants.id)` grows
(discovery added photos), the walk restarts at the top, through
`job.commit`, so new imports do not wait for the wrap.

### Priority folders in `search_analysis::Service`

- `priority: Mutex<Vec<Priority>>` where `Priority { source_id, rel, asked_at }`.
  Persisted in `<runtime>/analysis-priority.json` (written after the lock is
  dropped, from a copy; a generation number so an older write never lands
  after a newer one). Loaded at start.
- `scan()` first takes the priority folders (clone under the lock, drop it)
  and pages `pending_analyses_in(source_id, rel, cursor, 32)` with the same
  filters, its own cursor per folder. If a folder page offers nothing
  (everything skipped: share waiting for quiet, provider-owned, hidden,
  unavailable), the scan falls through to the next folder and then the
  global walk, so a stuck folder never blocks analysis. A folder is removed
  only when a full pass over it, from its start, finds nothing pending at all
  (not merely nothing offerable). Removal and cursor writes go through
  `job.commit`, so a scan from before `search_cache_clear` cannot touch
  `priority` afterwards.
- The service has no wake signal (its loop sleeps 1 s, scans every
  `SCAN_EVERY`): add an `AtomicBool` "scan soon" the command sets.
- A priority folder skips `LOCAL_QUIET`? **No**: the quiet rule protects
  editing. It does skip `SHARE_QUIET`'s "network folder waits 120 s" only in
  the sense that it is still a network folder: keep both waits. The user asked
  for order, not for analysis during editing.
- Commands: `search_analyze_folder(source_id, rel)` (adds, returns place),
  `search_analyze_folder_cancel(source_id, rel)`. Sync: memory only (no
  `load_source_roots`, which reads the mount table); the file write and the
  root lookup go on the service thread.
- Faces: the popover action also calls the existing `faces_scan_folder`
  when Faces is on.

Locks: `priority` is a leaf lock. Never held across SQL, file IO, the
queue's `state`, or `publish`. `scan()` runs on the queue's worker; it takes
`priority` briefly, releases, then queries. Cancel: `search_cache_clear`
(`AnalysisQueue::cancel`) also clears `priority` after `cancel()` returns.
No new thread, no new queue; the existing epoch/commit rules apply to every
publication.

What the user waits on: nothing. The command returns after a memory change;
the ring updates on the next status poll.

### Reindex one folder

`catalog_reindex_folder(source_id, rel)`: refused for an Accelerator source
(as `catalog_reindex`). On the catalog writer, mark the subtree's present
photos' details as not read (`reset_for_rebuild` scoped to the subtree's
`dir_id`s), **without** the variant reset `catalog_reindex` does
(`metadata_json=NULL, metadata_refresh=1`): re-reading file details should
not send every photo back through the engine's metadata refresh. Then
`metadata_start([source_id])`, which reads only photos without details.
Known cost: `meta_one` then runs discovery for the whole source (a
`read_dir` of every folder; slow on a NAS). Accepted for now and noted in
the docs; scoping discovery is a follow-up.

No rescan of the subtree: `finish_run`'s sweep marks every directory not
seen in the run as gone, so a subtree scan needs a prefix-limited sweep.
Finding new or removed files stays **Check for changes** (per source).

## Front end

- `catalogModel.ts`: `FeatureView { id: 'details'|'search'|'faces', done, total, state: 'done'|'active'|'waiting'|'paused'|'failed'|'off' }`
  from the job phases (details) and the counts (search, faces).
- `IndexPopover.tsx`: `ProgressRing` draws up to three concentric rings
  (r = 9, 6.5, 4 in the 22 px box) with `--idx-details`, `--idx-search`,
  `--idx-faces`; the title from the features; the popover rows and actions.
  `FolderTree` rows get rings from `TreeNode` counts.
- Colors: tokens in `styles.css` and `design-system/css/tokens.css` +
  `themes.js`, checked for contrast in light and dark; not hue alone: the
  hover and popover name each ring, and rings keep fixed positions.
- Polling: while a popover is open, `catalog_folder_features` every 2 s (as
  `AnalysisStatus` polls); tree counts refresh on the existing catalog
  events plus a slow (30 s) refresh while analysis is active.
- i18n: all new strings in the 7 catalogs.
- Docs: `library-index.md` (icon table, "What indexing does", a new
  "See what is indexed" task, the two actions), `architecture.md`,
  `code-map.md` if a file is added, the design-system catalog example, and
  `RELEASE_NOTES.md` (0.56.0: Improvements).

## Tests

- Rust: keyset order (newest first, NULL capture last, ties by id, cursor
  resumes, reset on empty); priority folder drained before the global walk,
  persisted and reloaded, cleared by cache clear; counts on a fixture index
  (subtree, failures, videos, other provider); reindex-folder resets only
  the subtree.
- TS: `FeatureView` mapping, ring list, titles; locales test.
- GUI spec: popover shows the rows on a small indexed fixture folder, and
  Analyze now moves its ring.
- `node --test verify/blocking-commands.test.mjs` if present.

## Commits (each builds)

1. Smart search: newest photos first.
2. Library Index: what is indexed, per folder (counts, rings, hover, popover).
3. Smart search: analyze one folder first.
4. Library Index: reindex one folder.
