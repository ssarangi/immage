# Immage fork: features built on the `culling-port` branch

This is a tour of what has been added to a fork of Immage, written for the original
author to judge what is worth upstreaming. It is a showcase, not a user guide. The
user-facing text is in `app/docs/` on the branch.

Everything below was run in the real app against a development library. Where a recording
is out of date, or a claim is not fully verified, the section says so. The photos shown are
a 250-frame bird shoot and a folder of public-domain official portraits used as the face
demo.

## Contents

1. [Grid overview](#grid-overview)
2. [Auto Cull](#auto-cull)
3. [Scenes](#scenes)
4. [Statistics and the Catalog tab](#statistics-and-the-catalog-tab)
5. [People (faces)](#people-faces)
6. [Gemini critique](#gemini-critique)
7. [Gemini natural-language search](#gemini-natural-language-search)
8. [Auto keywords](#auto-keywords)
9. [Also in this branch](#also-in-this-branch)
10. [What we would like to upstream first](#what-we-would-like-to-upstream-first)
11. [What is not done / known limits](#what-is-not-done--known-limits)

Videos are linked as poster stills; click one to play the mp4 (GitHub plays it in the
browser, or download it).

## Grid overview

The branch keeps Immage's layout and adds to it: the Find column, the Catalog card, a
Scenes and a People tab next to Grid and Edit, and an Auto Cull button in the bottom
toolbar. This screenshot is the grid on the 250-photo bird shoot.

![The grid on a 250-photo shoot](media/image-01-grid.png)

## Auto Cull

**What it does.** Measures every photo in the open folder (sharpness, focus, exposure),
groups look-alikes into sets, and proposes a keeper per set, rejects for blurry frames and
for worse duplicates, and a share of the keepers as highlights. Nothing changes until you
press Apply, and Apply can be undone.

**Why a DAM needs it.** A burst shoot of birds or sport leaves thousands of near-identical
frames. Rating them by hand is the slowest part of the job. A first pass that is explainable
("blurry", "duplicate of a better frame") and reversible lets the photographer review
decisions instead of making all of them.

**How it works / where data lives.** All analysis is local; no network and no Gemini is
needed. Apply uses darktable's own reject flag, star rating and color label, so decisions
show in the filmstrip and Find and are written to the XMP sidecars; nothing is moved or
deleted. Sessions and measured scores are in `cull.sqlite` in the app's runtime folder.

**Status.** Built and live-tested. On the 250-photo run: 126 keep, 124 reject, 21 sets;
Apply wrote 124 sidecars and Undo restored ratings and flags. See the limits below for what
was not tested.

**About the two recordings below.** Videos 01 and 02 were recorded on the fork's older
review layout (the review is a Cull panel in Find's slot). The current design is the one in
video 10, recorded on the separate branch `autocull-upstream`, which is based on upstream
release 0.49.0 and has only Auto Cull in it. If you only watch one, watch video 10.

### Setup and run (older fork layout)

[![Auto Cull setup and run](media/poster-01.png)](media/video-01-auto-cull-setup-and-run.mp4)

[Watch: Auto Cull setup and run (0:22, 579 KB)](media/video-01-auto-cull-setup-and-run.mp4)

The setup window (shoot type, how many duplicates to reject, highlight share, blur
threshold, face options) and a run that continues in the activity line while you browse.

### Review (older fork layout)

[![Auto Cull review](media/poster-02.png)](media/video-02-auto-cull-review.mp4)

[Watch: Auto Cull review (0:30, 884 KB)](media/video-02-auto-cull-review.mp4)

Filtering the grid by Duplicates, Blurry and Rejected, then opening a photo to see why it
was kept (sharpness, focus and exposure scores, Keep / Reject / Make best buttons).

### Walkthrough on the 0.49 branch (current design)

[![Auto Cull walkthrough on 0.49](media/poster-10.png)](media/video-10-auto-cull-walkthrough.mp4)

[Watch: Auto Cull walkthrough on the 0.49 branch (2:04, 2.3 MB)](media/video-10-auto-cull-walkthrough.mp4)

The review lives in its own Auto Cull card in the Library column with one Show list and a
sticky Apply footer, badges on the thumbnails (Keep green, Reject red, Best amber), a
lightbox with override buttons, Apply, and the thumbnails of rejected photos dimmed after it.

## Scenes

**What it does.** A timeline view that shows the folder as moments instead of a wall of
thumbnails. A new scene starts after a gap of more than 60 seconds, or when the frame looks
different from the recent ones; a gap of over 20 minutes or a new day starts a new block.
Each scene is a card with its best frame, frame count and quality score. A scene can be
accepted or rejected as a whole.

**Why a DAM needs it.** A wedding or a day at a wildlife hide is thousands of frames that
are really a few hundred moments. Deciding per moment, then drilling into only the moments
that matter, matches how people think about a shoot.

**How it works / where data lives.** Grouping uses capture time and the thumbnails the grid
already made, so no photo is opened and a network drive is not read again. It never moves,
renames or deletes a photo. Scene hashes, accepted frames and split/merge overrides are in
`scenes.sqlite`; Accept writes a green color label (optionally one star).

**Status.** Built and live-tested. Measured on 20,000 synthetic thumbnails: cold 6.1 s with
4 workers, warm about 0.1 s. Not measured on a real 20,000-photo library.

[![Scenes](media/poster-03.png)](media/video-03-scenes.mp4)

[Watch: Scenes (0:20, 321 KB)](media/video-03-scenes.mp4)

## Statistics and the Catalog tab

**What it does.** A full-window overlay that answers questions about the whole library:
cameras and lenses, exposure, time, places, top-rated images and people, with every chart
acting as a filter on the others. The Catalog tab covers the library itself rather than the
photos: how far each background job (metadata, thumbnails, faces, keywords, search) has got,
photos per source, file types, and when each source was last scanned.

**Why a DAM needs it.** With a library on a NAS that is partly indexed, the first question
is "what is in there, and how much of it has the app actually looked at?" The Catalog tab
answers that without touching the NAS; the other tabs answer "which body or lens gives me
the most keepers?"

**How it works / where data lives.** Read only. The photo tabs aggregate the local search
cache; the Catalog tab reads `catalog.sqlite`, `faces.sqlite` and `tags.sqlite`. It never
stats, lists or opens a photo file, and offline sources come from stored state, not a fresh
probe.

**Status.** Built and live-tested for the Catalog tab. In this recording the Cameras and Top
images tabs include the development fixture data (the gradient and noise thumbnails are
placeholder images, not photos); the Catalog tab shows the real 9,453-photo network catalog.

[![Statistics](media/poster-04.png)](media/video-04-statistics.mp4)

[Watch: Statistics incl. the Catalog tab (0:36, 705 KB)](media/video-04-statistics.mp4)

## People (faces)

**What it does.** Finds faces in the open folder or the whole Catalog, groups look-alikes
into unnamed groups, and lets you name a group in one step, merge, ignore or confirm. Named
people appear on the photo (a named face always shows its name, an unnamed one on hover), in
a person card in the Library column, and as a Find filter. It is off until you turn it on
and consent.

**Why a DAM needs it.** "Find every photo of X" is the most common request after a family
event or a commissioned shoot, and keyword by hand does not scale. Grouping first and
naming once is far cheaper than tagging photo by photo.

**How it works / where data lives.** Everything runs locally: YuNet detection and SFace
embeddings (about 39 MB) run through the engine's ONNX runtime. Face data is biometric, so it
is stored only in `faces.sqlite` in the app data folder; nothing is written to photos or
sidecars, nothing is uploaded, and one button deletes all of it. It is also an optional
Backup component.

**Status.** Built and live-tested on the public-domain portrait folder shown here. The model
download URLs and commit pins were not checked online from the build environment (see the
limits). The closed-eyes verdict is experimental.

### Scan

[![People scan](media/poster-05.png)](media/video-05-people-scan.mp4)

[Watch: People scan (0:40, 190 KB)](media/video-05-people-scan.mp4)

The scan strip with progress and time left; faces gather into unnamed groups as it runs.

### Naming

[![People naming](media/poster-06.png)](media/video-06-people-naming.mp4)

[Watch: People naming (0:26, 146 KB)](media/video-06-people-naming.mp4)

Naming a group of 7 faces. The other groups stay as they are; Undo is offered.

### Screenshots

Unnamed groups after the scan:

![Unnamed face groups](media/image-02-people-groups.png)

The groups after naming, with counts per person:

![Named people](media/image-03-people-named.png)

The grid afterwards, with the People card in the Library column listing the faces of the
selected photo:

![Person card in the Library column](media/image-04-people-card.png)

The face-boxes-on-photo screenshot (names drawn on the faces in the editor) was left out of
this document because it showed a local file path. The behavior is covered by the
description above.

## Gemini critique

**What it does.** Asks Google Gemini for an honest critique of one photo: a headline, a
short summary, and numbered regions on the picture split into "What works" and "What to
improve". Hovering a row outlines its region on the photo; clicking pins it.

**Why a DAM needs it.** Photographers rarely get plain feedback on a frame, and when culling
you want to know why a technically sharp frame still feels weak (here, a branch crossing the
bird's face). It is a second opinion, not a score that decides anything.

**How it works / where data lives.** Opt-in: it needs your own Gemini API key, stored in the
OS keychain (never in settings), and a switch in Preferences. Only the photo's preview, a
JPEG of at most 1024 px on the long edge, is sent to Google; no metadata, path or other
photo. Answers are cached on this computer in `gemini-critiques.sqlite`, keyed by file, size,
modified time and prompt version, so a repeat view sends nothing. If one model is overloaded
it tries the next. Nothing is written to XMP.

**Status.** Built and live-tested with a real key (the footer in the screenshot names the
model that answered). Quality of the critique is Gemini's; we did not evaluate it
systematically.

[![Gemini critique](media/poster-07.png)](media/video-07-gemini-critique.mp4)

[Watch: Gemini critique (0:40, 745 KB)](media/video-07-gemini-critique.mp4)

![A critique with numbered regions](media/image-06-gemini-critique.png)

## Gemini natural-language search

**What it does.** A box in Find, "Describe the photos in words": type a sentence such as
"photos with 4 stars or more taken at ISO 1000 or higher" and Gemini turns it into Find
filters (rating, edited, RAW, keywords, dates, color label, camera or lens). The line under
the box says what it understood and lists anything Find has no filter for as not applied.

**Why a DAM needs it.** Nobody remembers the exact filter combination, and keywords are
never perfect. Typing the question the way you would ask a person works without a
well-kept keyword set, and the result is ordinary Find filters you can read and adjust.

**How it works / where data lives.** Only the sentence and today's date are sent to Gemini;
it never sees the catalog and cannot run queries. It returns filter values that Find applies
locally. Same key and switch as the critique.

**Status.** Built and live-tested. In the recording the sentence becomes a 4-plus-star
filter and the grid narrows from 250 to 6 photos. Complex questions can map only partly.

[![Gemini search](media/poster-08.png)](media/video-08-gemini-search.mp4)

[Watch: Gemini natural-language search (0:20, 323 KB)](media/video-08-gemini-search.mp4)

![The sentence turned into a Find filter](media/image-07-gemini-search.png)

## Auto keywords

**What it does.** Adds keywords for what is in each photo ("bird", "branch", "woman",
"meeting") using the RAM++ tagging model. They appear in the Keywording card under a
separate Auto-keywords line, apart from your own, and the hover card on a thumbnail shows
them too. They are real keywords, so Find and other programs see them.

**Why a DAM needs it.** Large libraries are never fully keyworded, so keyword search misses
photos. A first machine pass makes the library searchable by content, and the rest is
manual refinement.

**How it works / where data lives.** The model (about 1.8 GB) is a separate download and
runs locally on the engine; nothing is uploaded. Added keywords are written to the photo's
keywords and XMP sidecar, your own keywords are never changed or removed, and the ones the
analysis added can be taken off again. Tags, health and backoff state are in `tags.sqlite`.

**Status.** Built and live-tested on the bird shoot and the portrait folder. Per-photo
confidence is not exposed, so there is no accept/reject step per keyword; they are applied
and removable. Keywords are English only.

[![Auto keywords](media/poster-09.png)](media/video-09-auto-tags.mp4)

[Watch: Auto keywords (0:26, 433 KB)](media/video-09-auto-tags.mp4)

![Auto-keywords and the thumbnail hover card](media/image-08-auto-tags-hover-card.png)

## Also in this branch

No recordings for these.

- **RAW+JPG stack switch.** A labelled On/Off switch in the bottom toolbar that shows a raw
  and its JPEG as one photo; it is the same setting as in Preferences.
- **Photo hover card.** Hovering a thumbnail shows file name, size, capture time, exposure,
  keywords and people from data the grid already holds, with no extra read.
- **View tabs.** Grid, Edit, Scenes and People tabs in the top strip.
- **Exposure compensation fix.** A photo with no value no longer shows -3.4e38 EV on its card
  or in export names.
- **NAS catalog statistics.** Catalog coverage and per-source numbers (the Catalog tab above),
  plus a chart icon on the Catalog card that opens Statistics.

## What we would like to upstream first

In this order, each as its own pull request:

1. **Auto Cull alone**, on the branch `autocull-upstream` (based on release 0.49.0, 14
   commits, Auto Cull only: no Gemini, faces or Scenes). It is not pushed and no pull
   request is open; we wanted to ask first. Open questions we would settle with you: where
   the entry points go in the toolbar and Photo menu, and how it should relate to Scenes.
2. **Gemini** (critique and natural-language search), as an optional, off-by-default feature
   behind the user's own key.
3. **Scenes**, which builds on Auto Cull's scoring.
4. **Faces (People) and Auto keywords**, last, because they bring model downloads and the
   most new data stores.

## What is not done / known limits

- **Auto Cull upstream branch:** not tested with RAW+JPEG stacks, a NAS folder, thousands of
  photos, narrow windows, Windows or macOS. French strings are drafts. Undo leaves behind the
  sidecars Apply created (with the original values in them). It has not been rebased on the
  latest 0.49 point release.
- **Scenes:** the first (cold) build is 6.1 s for 20,000 thumbnails on a 4-worker cap,
  slower than the 3 s we aimed for. A file edited after it was scored keeps its old score
  until it is scored again.
- **Faces:** the model download URLs and commit pins were checked offline only and must be
  verified before a release. The closed-eyes detector cannot tell shut eyes from a downward
  gaze, so it is experimental and off by default; its weights have no stated licence, so the
  app does not download them (you supply the file). Tested on a small public-domain folder,
  not on a large personal library.
- **Gemini:** needs a user key and a network; results vary by model; critiques are
  advisory. Terms and costs are the user's own with Google.
- **Auto keywords:** English only; 1.8 GB model; no per-keyword confidence.
- **Statistics:** the Catalog tab reads stored state, so numbers lag a job that is running
  until its next progress tick.
- **Platforms:** developed and run on Linux; macOS and Windows were not run for these
  features on this branch.
