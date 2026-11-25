// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors

//! Reply and argument types of the Catalog commands (catalog_cmds.rs). The page
//! gets them as generated bindings; see notes/catalog-ux-spec.md section 10.

use crate::catalog_meta_job::{MetaCoverage, MetaReport};
use crate::catalog_scan::ScanReport;
use crate::catalog_thumb_job::ThumbReport;
use crate::catalog_thumbs::ThumbCoverage;
use serde::{Deserialize, Serialize};
use specta::Type;

/// What `source_detect` learned of a folder before it is added.
#[derive(Debug, Clone, Serialize, Type)]
pub struct SourceDetect {
    /// "Network share, SMB (host, share)", "Drive (exfat)" or "Local disk".
    pub storage: String,
    pub kind: String,
    pub protocol: Option<String>,
    pub host: Option<String>,
    pub share: Option<String>,
    pub fs_type: String,
    pub mount_path: String,
    /// The folder answered and is a directory.
    pub readable: bool,
    /// Behind an idle automount: adding it is allowed offline.
    pub asleep: bool,
    /// An existing source this one would overlap.
    pub overlaps: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Type)]
pub struct SpeedTest {
    pub listing_per_s: f64,
    /// Reading headers is measured by the metadata phase; always null for now.
    pub reading_per_s: Option<f64>,
    /// "fast", "good", "slow", "very_slow" or "failed".
    pub verdict: String,
    pub sampled: u64,
    pub elapsed_s: f64,
}

#[derive(Debug, Clone, Deserialize, Type)]
pub struct SourceAdd {
    pub path: String,
    pub name: Option<String>,
    /// "launch", "manual" or "every=6h".
    pub policy: String,
    pub include_subfolders: bool,
    pub index_now: bool,
    pub allow_offline: bool,
}

#[derive(Debug, Clone, Deserialize, Type)]
pub struct SourcePatch {
    pub name: Option<String>,
    pub policy: Option<String>,
    pub enabled: Option<bool>,
    /// "auto", "yes" or "no".
    pub treat_as_network: Option<String>,
    pub dir_skip: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Type)]
pub struct ScanSummary {
    pub source_id: i64,
    pub job_id: i64,
    /// complete | incomplete | offline | cancelled | interrupted | failed
    pub state: String,
    pub resumed: bool,
    pub elapsed_s: f64,
    pub found: u64,
    pub folders: u64,
    pub new: u64,
    pub changed: u64,
    pub unchanged: u64,
    pub missing: u64,
    pub unreadable: u64,
    pub incomplete_dirs: Vec<String>,
    pub files_per_s_list: f64,
    pub error: Option<String>,
}

impl From<&ScanReport> for ScanSummary {
    fn from(r: &ScanReport) -> Self {
        Self {
            source_id: r.source_id,
            job_id: r.job_id,
            state: r.state.to_string(),
            resumed: r.resumed,
            elapsed_s: r.elapsed.as_secs_f64(),
            found: r.totals.found,
            folders: r.totals.dirs,
            new: r.totals.new,
            changed: r.totals.changed,
            unchanged: r.totals.unchanged,
            missing: r.totals.missing,
            unreadable: r.totals.unreadable,
            incomplete_dirs: r.totals.incomplete_dirs.iter().map(|d| d.0.clone()).collect(),
            files_per_s_list: r.files_per_s,
            error: r.error.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Type)]
pub struct CatalogStatus {
    pub path: String,
    pub schema: i64,
    pub bytes: u64,
    pub photos: i64,
    pub missing: i64,
    pub sources: i64,
    pub online: i64,
    pub offline: i64,
    pub jobs_running: i64,
    /// Photos by metadata state: read, waiting, failed (retried by the next run) and
    /// unparsed (a format the Rust extractor cannot read).
    pub metadata: MetaCoverage,
    /// Photos by thumbnail state (catalog_thumbs.rs).
    pub thumbnails: ThumbCoverage,
}

/// What a finished metadata run reports (the `catalog://metadata-finished` event).
#[derive(Debug, Clone, Serialize, Type)]
pub struct MetaSummary {
    pub source_id: i64,
    pub job_id: i64,
    /// complete | cancelled | interrupted | offline | failed
    pub state: String,
    pub resumed: bool,
    pub elapsed_s: f64,
    pub total: u64,
    pub done: u64,
    pub sidecar_only: u64,
    pub failed: u64,
    pub unparsed: u64,
    pub skipped: u64,
    pub reads: u64,
    pub escalations: u64,
    pub bytes_read: u64,
    pub per_s: f64,
    pub p50_ms: f64,
    pub p95_ms: f64,
    /// Renamed or moved photos matched to their old rows.
    pub relinked: u64,
    pub ambiguous: u64,
    pub error: Option<String>,
}

impl From<&MetaReport> for MetaSummary {
    fn from(r: &MetaReport) -> Self {
        Self {
            source_id: r.source_id,
            job_id: r.job_id,
            state: r.state.to_string(),
            resumed: r.resumed,
            elapsed_s: r.elapsed.as_secs_f64(),
            total: r.total,
            done: r.done,
            sidecar_only: r.sidecar_only,
            failed: r.failed,
            unparsed: r.unparsed,
            skipped: r.skipped,
            reads: r.reads,
            escalations: r.escalations,
            bytes_read: r.bytes_read,
            per_s: r.per_s,
            p50_ms: r.p50_ms,
            p95_ms: r.p95_ms,
            relinked: r.relink.relinked,
            ambiguous: r.relink.ambiguous,
            error: r.error.clone(),
        }
    }
}

/// What a finished thumbnail run reports (the `catalog://thumbnails-finished` event).
#[derive(Debug, Clone, Serialize, Type)]
pub struct ThumbSummary {
    pub source_id: i64,
    pub job_id: i64,
    /// complete | cancelled | interrupted | offline | disk_full | failed
    pub state: String,
    pub resumed: bool,
    pub elapsed_s: f64,
    pub total: u64,
    pub done: u64,
    pub failed: u64,
    /// Left for the app's engine, or for a policy that allows whole JPEGs.
    pub deferred: u64,
    pub skipped: u64,
    pub from_preview: u64,
    pub from_exif: u64,
    pub from_jpeg: u64,
    pub from_engine: u64,
    /// Thumbnails linked into the library thumbnail cache.
    pub linked: u64,
    pub reads: u64,
    pub bytes_read: u64,
    pub thumbnail_bytes: u64,
    pub per_s: f64,
    pub p50_ms: f64,
    pub p95_ms: f64,
    pub error: Option<String>,
}

impl From<&ThumbReport> for ThumbSummary {
    fn from(r: &ThumbReport) -> Self {
        Self {
            source_id: r.source_id,
            job_id: r.job_id,
            state: r.state.to_string(),
            resumed: r.resumed,
            elapsed_s: r.elapsed.as_secs_f64(),
            total: r.total,
            done: r.done,
            failed: r.failed,
            deferred: r.deferred,
            skipped: r.skipped,
            from_preview: r.from_preview,
            from_exif: r.from_exif,
            from_jpeg: r.from_jpeg,
            from_engine: r.from_engine,
            linked: r.linked,
            reads: r.reads,
            bytes_read: r.bytes_read,
            thumbnail_bytes: r.thumb_bytes,
            per_s: r.per_s,
            p50_ms: r.p50_ms,
            p95_ms: r.p95_ms,
            error: r.error.clone(),
        }
    }
}

// ---- catalog_stats ---------------------------------------------------------------------------------

/// Everything the Statistics > Catalog page shows, read from the stored catalog, faces and keyword
/// databases and the in-memory job state. No photo, folder or source is touched to make it.
#[derive(Debug, Clone, Serialize, Type)]
pub struct CatalogStats {
    /// Unix seconds when this was computed.
    pub as_of: i64,
    pub schema: i64,
    /// catalog.sqlite on disk.
    pub db_bytes: u64,
    /// Scan, metadata and thumbnail jobs running now.
    pub jobs_running: i64,
    pub totals: StatsTotals,
    /// Present photos by file extension, most numerous first (at most 24).
    pub types: Vec<StatsType>,
    pub sources: Vec<StatsSource>,
    pub time: StatsTime,
    pub pipelines: StatsPipelines,
}

#[derive(Debug, Clone, Default, Serialize, Type)]
pub struct StatsTotals {
    /// Present photos (photos marked missing are counted apart).
    pub photos: i64,
    pub missing: i64,
    pub bytes: i64,
    pub raw: i64,
    pub jpeg: i64,
    pub other: i64,
    pub raw_bytes: i64,
    pub jpeg_bytes: i64,
    pub other_bytes: i64,
    pub sources: i64,
    /// Sources answering by the stored mount state.
    pub online: i64,
    /// Sources away or asleep by the stored mount state (nothing is probed).
    pub offline: i64,
}

#[derive(Debug, Clone, Serialize, Type)]
pub struct StatsType {
    /// Lower case, no dot.
    pub ext: String,
    /// "raw", "jpeg" or "other".
    pub class: String,
    pub photos: i64,
    pub bytes: i64,
}

#[derive(Debug, Clone, Serialize, Type)]
pub struct StatsSource {
    pub id: i64,
    pub name: String,
    /// "nas", "drive" or "local".
    pub kind: String,
    /// "online", "asleep" or "offline": from the mount table, not a probe.
    pub state: String,
    /// The scan state stored for the source (never_indexed, idle, scanning, attention, paused ...).
    pub scan_state: String,
    pub enabled: bool,
    pub photos: i64,
    pub missing: i64,
    pub bytes: i64,
    pub raw: i64,
    pub jpeg: i64,
    pub other: i64,
    /// Unix seconds of the last finished scan, if any.
    pub last_scan: Option<i64>,
    /// Unix seconds of the last scan that ended complete. The numbers of an offline source are as of this.
    pub as_of: Option<i64>,
    pub error: Option<String>,
    pub metadata_done: i64,
    pub metadata_pending: i64,
    pub thumbnails_done: i64,
    pub faces_done: i64,
}

#[derive(Debug, Clone, Serialize, Type)]
pub struct StatsYear {
    pub year: i32,
    pub photos: i64,
}

#[derive(Debug, Clone, Serialize, Type)]
pub struct StatsMonth {
    pub year: i32,
    /// 1 to 12.
    pub month: u8,
    pub photos: i64,
}

#[derive(Debug, Clone, Serialize, Type)]
pub struct StatsTime {
    /// Capture time as unix seconds of the written wall-clock read as UTC, over dated present photos.
    pub oldest: Option<i64>,
    pub newest: Option<i64>,
    /// Present photos with no capture time (metadata not read yet, or none in the file).
    pub undated: i64,
    /// Present photos with a capture time before 1990 or after next year: left out of the charts.
    pub odd_dates: i64,
    /// Photos first found in the last 7 and 30 days (by `discovered_at`).
    pub added_7d: i64,
    pub added_30d: i64,
    /// Every year from the oldest to the newest, empty years as zero.
    pub years: Vec<StatsYear>,
    /// The last 24 months up to the current one, empty months as zero.
    pub months: Vec<StatsMonth>,
}

/// One analysis over the present photos of the catalog. The counts add up to `total` when `known`.
#[derive(Debug, Clone, Default, Serialize, Type)]
pub struct StatsPipeline {
    /// The analysis is switched on (metadata and thumbnails always are).
    pub enabled: bool,
    /// False when the live count (a service not started, a store that cannot be read) is not available:
    /// then only `total` is meaningful.
    pub known: bool,
    pub total: i64,
    pub done: i64,
    /// Waiting or queued.
    pub pending: i64,
    /// Nothing has looked at them and nothing is queued.
    pub not_scanned: i64,
    pub failed: i64,
    /// Photos of network sources the analysis is not allowed to scan (Faces).
    pub skipped_network: i64,
    /// Faces: scanned photos with a face confirmed as a named person.
    pub confirmed: Option<i64>,
    /// Faces: scanned photos with faces but none of them named yet.
    pub unreviewed: Option<i64>,
    /// Thumbnails: bytes on disk.
    pub bytes: i64,
}

#[derive(Debug, Clone, Serialize, Type)]
pub struct StatsPipelines {
    pub metadata: StatsPipeline,
    pub thumbnails: StatsPipeline,
    pub faces: StatsPipeline,
    pub keywords: StatsPipeline,
    pub search: StatsPipeline,
}
