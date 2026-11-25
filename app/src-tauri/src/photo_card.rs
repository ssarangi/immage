// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors

//! The grid hover card's two missing facts (notes/grid-hover-card-spec.md, phase 2): a photo's file
//! size and which of its keywords the analysis attached. Read-only, and it never takes the engine's
//! mutex. The size comes from the catalog's `photos.size`; a file is stat'ed only when it is not in
//! the catalog, or its row is gone, and then only on a local volume that is online and answering.
//! A network or offline path is never touched.

use crate::catalog_sources::{availability, list_sources, system_uuid_of, Availability, MountTable};
use crate::volumes::MountSnapshot;
use serde::Serialize;
use specta::Type;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::State;

/// How many photos one call answers; the page asks for the one under the pointer.
const MAX_PATHS: usize = 50;
/// How long a stat may take before the size is given up on.
const STAT_CAP: Duration = Duration::from_millis(200);

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct PhotoCardExtra {
    pub path: String,
    /// None when unknown: offline, a network share, or not stored.
    pub bytes: Option<u64>,
    /// The keywords the analysis attached (not the ones the user typed).
    pub auto_keywords: Vec<String>,
}

/// A catalog source as the lookup needs it.
pub struct Root {
    pub id: i64,
    pub abs: PathBuf,
    /// Online and not a network share: the only kind whose files may be stat'ed.
    pub local_online: bool,
}

/// The outside world, so a test can prove what is touched.
pub struct Probe<'a> {
    /// `photos.size` for a source and the path under its root.
    pub row_size: &'a dyn Fn(i64, &str) -> Option<u64>,
    /// A volume the mount table calls a network share (or cannot place under /mnt or /media).
    pub network: &'a dyn Fn(&Path) -> bool,
    /// Whether the volume answers a stat in time.
    pub answering: &'a dyn Fn(&Path) -> bool,
    /// The file's size, bounded by `STAT_CAP`.
    pub stat: &'a dyn Fn(&Path) -> Option<u64>,
}

fn bytes_of(path: &str, roots: &[Root], p: &Probe) -> Option<u64> {
    let at = Path::new(path);
    // the source whose root is nearest the photo
    let root = roots.iter().filter(|r| at.starts_with(&r.abs)).max_by_key(|r| r.abs.as_os_str().len());
    match root {
        Some(r) => {
            let rel = at.strip_prefix(&r.abs).ok()?.to_string_lossy().replace('\\', "/");
            if let Some(n) = (p.row_size)(r.id, &rel) {
                return Some(n);
            }
            (r.local_online && !(p.network)(at) && (p.answering)(at)).then(|| (p.stat)(at)).flatten()
        }
        None => (!(p.network)(at) && (p.answering)(at)).then(|| (p.stat)(at)).flatten(),
    }
}

/// The extras for these photos, in order. `applied` is the analysis's keywords for one path.
pub fn extras(paths: &[String], roots: &[Root], p: &Probe, applied: &dyn Fn(&str) -> Vec<String>) -> Vec<PhotoCardExtra> {
    paths
        .iter()
        .take(MAX_PATHS)
        .map(|path| PhotoCardExtra { path: path.clone(), bytes: bytes_of(path, roots, p), auto_keywords: applied(path) })
        .collect()
}

fn stat_capped(path: &Path) -> Option<u64> {
    let (tx, rx) = std::sync::mpsc::channel();
    let at = path.to_path_buf();
    std::thread::Builder::new().name("photo-card-stat".into()).spawn(move || {
        let _ = tx.send(std::fs::metadata(&at).ok().filter(|m| m.is_file()).map(|m| m.len()));
    }).ok()?;
    rx.recv_timeout(STAT_CAP).ok().flatten()
}

/// File size and automatic keywords for the photos a hover card shows. Read-only; no engine request.
#[tauri::command]
#[specta::specta]
pub async fn photo_card(ai: State<'_, crate::pack_cmds::AiState>, paths: Vec<String>) -> Result<Vec<PhotoCardExtra>, String> {
    let tags = ai.tags.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let paths: Vec<String> = paths.into_iter().take(MAX_PATHS).collect();
        let db = crate::catalog_cmds::existing_catalog_db();
        let conn = db.as_ref().and_then(|d| d.read().ok());
        let snapshot = MountSnapshot::take();
        let mut roots = Vec::new();
        if let Some(c) = &conn {
            let table = MountTable::current();
            for s in list_sources(c).unwrap_or_default() {
                if let Availability::Online { abs_root, .. } = availability(&table, &s, &system_uuid_of) {
                    let net = crate::catalog_sources::treats_as_network(&s, crate::volumes::is_network_fs(&s.fs_type));
                    roots.push(Root { id: s.id, abs: PathBuf::from(abs_root), local_online: !net });
                } else if let Some(m) = s.mount_path.as_deref() {
                    // offline or asleep: the catalog row still answers, nothing is stat'ed
                    roots.push(Root { id: s.id, abs: Path::new(m).join(s.rel_root.trim_start_matches('/')), local_online: false });
                }
            }
        }
        let row_size = |id: i64, rel: &str| -> Option<u64> {
            let c = conn.as_ref()?;
            c.query_row("SELECT size FROM photos WHERE source_id=?1 AND rel_path=?2 AND status='present'", rusqlite::params![id, rel], |r| r.get::<_, i64>(0))
                .ok()
                .map(|n| n.max(0) as u64)
        };
        let network = |p: &Path| snapshot.is_network(p);
        let probe = Probe { row_size: &row_size, network: &network, answering: &|p| crate::volumes::answering(p), stat: &stat_capped };
        Ok(extras(&paths, &roots, &probe, &|p| tags.applied_for(p).unwrap_or_default()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    fn roots() -> Vec<Root> {
        vec![
            Root { id: 1, abs: "/home/u/photos".into(), local_online: true },
            Root { id: 2, abs: "/mnt/nas/photos".into(), local_online: false },
        ]
    }

    #[test]
    fn row_size_wins_and_nothing_is_stat_ed() {
        let stats = Cell::new(0);
        let row = |id: i64, rel: &str| (id == 1 && rel == "a/b.raf").then_some(42);
        let probe = Probe { row_size: &row, network: &|_| false, answering: &|_| true, stat: &|_| { stats.set(stats.get() + 1); Some(7) } };
        let out = extras(&["/home/u/photos/a/b.raf".into()], &roots(), &probe, &|_| vec!["sea".into()]);
        assert_eq!(out[0].bytes, Some(42));
        assert_eq!(out[0].auto_keywords, ["sea"]);
        assert_eq!(stats.get(), 0);
    }

    #[test]
    fn local_online_without_a_row_is_stat_ed() {
        let probe = Probe { row_size: &|_, _| None, network: &|_| false, answering: &|_| true, stat: &|_| Some(7) };
        assert_eq!(extras(&["/home/u/photos/new.jpg".into()], &roots(), &probe, &|_| vec![])[0].bytes, Some(7));
        // a volume that does not answer is never stat'ed
        let probe = Probe { row_size: &|_, _| None, network: &|_| false, answering: &|_| false, stat: &|_| panic!("stat") };
        assert_eq!(extras(&["/home/u/photos/new.jpg".into()], &roots(), &probe, &|_| vec![])[0].bytes, None);
    }

    #[test]
    fn network_and_offline_paths_make_no_fs_call() {
        // a cifs mount in the table: the real MountSnapshot judges it, and any fs call panics
        let snap = MountSnapshot::from_table("//nas/photos /mnt/nas/photos cifs rw 0 0\n//nas/misc /mnt/nas/misc cifs rw 0 0\n/dev/sda1 / ext4 rw 0 0\n");
        let network = |p: &Path| snap.is_network(p);
        let boom_answer = |_: &Path| -> bool { panic!("answering touched the volume") };
        let boom_stat = |_: &Path| -> Option<u64> { panic!("stat touched the file") };
        let probe = Probe { row_size: &|_, _| None, network: &network, answering: &boom_answer, stat: &boom_stat };
        // in a source marked offline or network, and not in any source
        for p in ["/mnt/nas/photos/x/y.raf", "/mnt/nas/misc/z.raf"] {
            assert_eq!(extras(&[p.into()], &roots(), &probe, &|_| vec![])[0].bytes, None, "{p}");
        }
        // a stored row still answers for a network source, without a stat
        let probe = Probe { row_size: &|id, rel| (id == 2 && rel == "x/y.raf").then_some(9), network: &network, answering: &boom_answer, stat: &boom_stat };
        assert_eq!(extras(&["/mnt/nas/photos/x/y.raf".into()], &roots(), &probe, &|_| vec![])[0].bytes, Some(9));
    }

    #[test]
    fn input_is_capped() {
        let paths: Vec<String> = (0..80).map(|i| format!("/x/{i}.jpg")).collect();
        let probe = Probe { row_size: &|_, _| None, network: &|_| true, answering: &|_| false, stat: &|_| None };
        assert_eq!(extras(&paths, &[], &probe, &|_| vec![]).len(), MAX_PATHS);
    }
}
