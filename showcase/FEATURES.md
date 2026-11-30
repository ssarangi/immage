# What I've been building on top of Immage

I have been working on a fork of Immage for a while, mostly because I shoot a lot of
bursts (birds, mostly) and keep my library on a NAS, and I kept running into the same
few problems. This page is a walk through what I added, with recordings, so you can
tell me which of it you would actually want in Immage and which you would not.

Everything here was run in the real app. The photos are a 250-frame bird shoot of mine
and a folder of public-domain official portraits for the face demos. Where something is
rough or I haven't tested it, I say so in the section.

Short version of what I'd like to propose: **Auto Cull first, on its own, on top of
0.49.0.** It's the smallest piece, it doesn't need any model download, and it's the one
I use most. The rest can wait until you've seen that.

## Contents

1. [Auto Cull](#auto-cull)
2. [Scenes](#scenes)
3. [Statistics and the Catalog tab](#statistics-and-the-catalog-tab)
4. [People](#people)
5. [Gemini critique](#gemini-critique)
6. [Searching in plain words](#searching-in-plain-words)
7. [Auto keywords](#auto-keywords)
8. [Smaller things](#smaller-things)
9. [What I'd send first](#what-id-send-first)
10. [What isn't done](#what-isnt-done)

The videos play right on this page. If one doesn't load for you, each has a download link under it.

![The grid on the 250-photo shoot](media/image-01-grid.png)

## Auto Cull

After a burst of birds in flight I'm left with a few thousand frames that are nearly the
same, and rating them one at a time is the slowest part of the job. Auto Cull is a first
pass. It measures sharpness, focus and exposure, groups look-alikes into sets, picks the
best frame of each set, and marks blurry frames and worse duplicates as rejects. A share
of the keepers (15% by default) get flagged as highlights.

The part I care about most is that nothing happens until you press Apply, every verdict
comes with a reason you can read ("duplicate of a better frame", "blurry"), and Apply can
be undone. Apply uses darktable's own reject flag, star rating and color label, so the
result shows up in the filmstrip and in Find and ends up in the XMP sidecars. Nothing is
moved or deleted, and no network is involved.

On the 250-photo run it kept 126, rejected 124 and found 21 sets. Apply wrote 124
sidecars, and Undo put every rating and flag back the way it was.

Two of the recordings below are from my fork's older layout, where the review sits in
Find's slot and is too busy. I redid it for 0.49.0 (own card, one filter list, a footer
with Apply and Undo) and that's the last video here. If you only watch one, watch that
one.

**Setup and run (older layout)**

<video src="https://github.com/ssarangi/immage/raw/main/showcase/media/video-01-auto-cull-setup-and-run.mp4" poster="https://github.com/ssarangi/immage/raw/main/showcase/media/poster-01.png" controls muted playsinline width="100%"></video>

[Download the mp4 (0:22, 579 KB)](media/video-01-auto-cull-setup-and-run.mp4)

**Review (older layout)**

<video src="https://github.com/ssarangi/immage/raw/main/showcase/media/video-02-auto-cull-review.mp4" poster="https://github.com/ssarangi/immage/raw/main/showcase/media/poster-02.png" controls muted playsinline width="100%"></video>

[Download the mp4 (0:30, 884 KB)](media/video-02-auto-cull-review.mp4)

**Walkthrough on the 0.49.0 branch**

<video src="https://github.com/ssarangi/immage/raw/main/showcase/media/video-10-auto-cull-walkthrough.mp4" poster="https://github.com/ssarangi/immage/raw/main/showcase/media/poster-10.png" controls muted playsinline width="100%"></video>

[Download the mp4 (2:04, 2.3 MB)](media/video-10-auto-cull-walkthrough.mp4)

This one runs through the whole thing: the two stub rows in the Culling card opening the
setup dialog, a run, filtering by Keep / Reject / Blurry / Duplicates / Highlights,
opening a photo to see why it was kept, overriding one, then Apply and Undo.

On the 0.49.0 branch I also dropped SQLite for this feature. A cull is a small JSON file
in the app data folder and the per-photo measurements live in the existing disk cache,
so it adds no database. (My fork still uses SQLite in a few places because it has a
catalog; I know that may not fit Immage today.)

## Scenes

A wedding or a day in a hide is thousands of frames but only a few hundred moments.
Scenes shows a folder as a timeline of moments instead of a wall of thumbnails. A new
scene starts after a gap of more than a minute or when the picture changes a lot, and
each card shows its best frame, how many frames it has and a quality score. You can
accept or reject a scene as a whole, or drill into it.

It reads capture times and the thumbnails the grid already has, so no photo is opened
and a network drive isn't read a second time. Nothing is moved, renamed or deleted.
Accepting a frame writes a green color label.

I timed it on 20,000 synthetic thumbnails: 6.1 seconds the first time, about 0.1
seconds after that. I haven't measured a real 20,000-photo library yet, and the cold
time is slower than I wanted.

<video src="https://github.com/ssarangi/immage/raw/main/showcase/media/video-03-scenes.mp4" poster="https://github.com/ssarangi/immage/raw/main/showcase/media/poster-03.png" controls muted playsinline width="100%"></video>

[Download the mp4 (0:20, 321 KB)](media/video-03-scenes.mp4)

## Statistics and the Catalog tab

A full-window page that answers questions about the whole library: which cameras and
lenses, what exposures, when, where, which frames made the cut. Every chart filters the
others, and it all comes from the local search cache.

The Catalog tab is the part I wanted most for the NAS. With a big library that's only
partly indexed, the first question is "what's in there, and how much of it has the app
looked at?" That tab shows how far each background job has got (metadata, thumbnails,
faces, keywords, search), photos per source, file types and when each source was last
scanned. It never touches the NAS to do that; it reads state the app already stored.

A caveat on the recording: the Cameras and Top images tabs here are showing my dev
fixture data, which is why you see gradient and noise thumbnails. Only the Catalog tab
is real, from a 9,453-photo network catalog.

<video src="https://github.com/ssarangi/immage/raw/main/showcase/media/video-04-statistics.mp4" poster="https://github.com/ssarangi/immage/raw/main/showcase/media/poster-04.png" controls muted playsinline width="100%"></video>

[Download the mp4 (0:36, 705 KB)](media/video-04-statistics.mp4)

## People

"Find every photo of this person" is what people ask for after a family event, and
keywording by hand doesn't scale. People finds faces in a folder or the whole catalog,
groups similar ones into unnamed groups, and lets you name a group once instead of
tagging photo by photo. You can also merge, ignore or confirm groups. Named people show
on the photo itself (a named face always shows its name, an unnamed one on hover), in a
card in the Library column, and as a Find filter.

It is off until you turn it on and agree to it. Everything runs on your machine: YuNet
for detection and SFace for matching, about 39 MB, through the engine's ONNX runtime.
Face data counts as biometric, so it only lives in `faces.sqlite` in the app data
folder. Nothing goes into photos or sidecars, nothing is uploaded, and one button
deletes all of it.

I've only tested this on the small public-domain folder you see here, not on a large
personal library. I haven't verified the model download URLs and pins online, so those
need checking before anything ships. The closed-eyes detection is experimental and off.

**Scanning**

<video src="https://github.com/ssarangi/immage/raw/main/showcase/media/video-05-people-scan.mp4" poster="https://github.com/ssarangi/immage/raw/main/showcase/media/poster-05.png" controls muted playsinline width="100%"></video>

[Download the mp4 (0:40, 190 KB)](media/video-05-people-scan.mp4)

**Naming a group**

<video src="https://github.com/ssarangi/immage/raw/main/showcase/media/video-06-people-naming.mp4" poster="https://github.com/ssarangi/immage/raw/main/showcase/media/poster-06.png" controls muted playsinline width="100%"></video>

[Download the mp4 (0:26, 146 KB)](media/video-06-people-naming.mp4)

Unnamed groups after the scan:

![Unnamed face groups](media/image-02-people-groups.png)

After naming, with counts per person:

![Named people](media/image-03-people-named.png)

The People card in the Library column, listing the faces in the selected photo:

![Person card in the Library column](media/image-04-people-card.png)

(I left out the screenshot of names drawn on the faces in the editor because it showed
a path on my machine.)

## Gemini critique

Sometimes a frame is technically sharp and still feels weak, and I can't tell why. This
asks Gemini for a plain critique of one photo: a headline, a short summary, and numbered
regions on the picture under "What works" and "What to improve". Hovering a row outlines
its region and clicking pins it. It's a second opinion and it never decides anything.

It is opt-in. You need your own Gemini API key, which goes in the OS keychain and not in
settings, plus a switch in Preferences. The only thing sent to Google is that one
photo's preview, a JPEG of at most 1024 pixels on the long side, with no metadata or
path. Answers are cached locally so looking again sends nothing, and if one model is
overloaded it tries the next. Nothing is written to XMP.

I haven't evaluated the quality of the critiques in any systematic way. That's Gemini's
doing, not mine.

<video src="https://github.com/ssarangi/immage/raw/main/showcase/media/video-07-gemini-critique.mp4" poster="https://github.com/ssarangi/immage/raw/main/showcase/media/poster-07.png" controls muted playsinline width="100%"></video>

[Download the mp4 (0:40, 745 KB)](media/video-07-gemini-critique.mp4)

![A critique with numbered regions](media/image-06-gemini-critique.png)

## Searching in plain words

Nobody remembers the exact combination of filters, and keywords are never complete.
There's a box in Find, "Describe the photos in words". Type something like "photos with
4 stars or more taken at ISO 1000 or higher" and Gemini turns it into ordinary Find
filters. A line underneath says what it understood and lists anything Find has no
filter for as not applied.

Only the sentence and today's date go to Gemini. It never sees the catalog and can't
run queries; it hands back filter values and Find applies them locally. Same key and
switch as the critique. In the recording that sentence narrows 250 photos to 6. Longer
questions sometimes only map partly, and the line underneath tells you when.

<video src="https://github.com/ssarangi/immage/raw/main/showcase/media/video-08-gemini-search.mp4" poster="https://github.com/ssarangi/immage/raw/main/showcase/media/poster-08.png" controls muted playsinline width="100%"></video>

[Download the mp4 (0:20, 323 KB)](media/video-08-gemini-search.mp4)

![The sentence turned into a Find filter](media/image-07-gemini-search.png)

## Auto keywords

Big libraries never get fully keyworded, so keyword search misses photos. This adds
keywords for what's in each photo ("bird", "branch", "woman", "meeting") using the RAM++
tagging model. They're real keywords, so Find and other programs see them, but they sit
on a separate "Auto-keywords" line in the Keywording card so you can tell them from your
own. The hover card on a thumbnail shows them too.

The model is a separate download of about 1.8 GB and runs locally; nothing is uploaded.
Keywords are written to the photo and its XMP sidecar, your own keywords are never
touched, and the ones the analysis added can be removed again. The tradeoffs: English
only, and there's no per-keyword confidence, so you can't accept or reject them one at a
time. They're applied and removable.

<video src="https://github.com/ssarangi/immage/raw/main/showcase/media/video-09-auto-tags.mp4" poster="https://github.com/ssarangi/immage/raw/main/showcase/media/poster-09.png" controls muted playsinline width="100%"></video>

[Download the mp4 (0:26, 433 KB)](media/video-09-auto-tags.mp4)

![Auto-keywords and the thumbnail hover card](media/image-08-auto-tags-hover-card.png)

## Smaller things

No recordings for these.

- **RAW+JPG switch.** A labelled On/Off switch in the bottom toolbar that shows a raw and
  its JPEG as one photo. It's the same setting as in Preferences.
- **Hover card.** Resting on a thumbnail shows file name, size, capture time, exposure,
  keywords and people, from data the grid already has.
- **View tabs.** Grid, Edit, Scenes and People in the top strip.
- **A bug.** A photo with no exposure compensation was showing -3.4e38 EV on its card
  and in export names. Fixed.
- **Chart icon on the Catalog card** that opens Statistics.

## What I'd send first

One pull request each, in this order:

1. **Auto Cull alone**, on a branch called `autocull-upstream` that sits on release
   0.49.0. Auto Cull only: no Gemini, no faces, no Scenes, no new database. It isn't
   pushed and there's no PR open, because I wanted to ask you first. The questions I'd
   like your view on are where the entry points belong (I kept your two stub rows,
   Blur detection and Duplicate detection, and added a Photo menu item) and how it
   should relate to Scenes.
2. **Gemini**, critique and plain-word search, optional and off unless you add a key.
3. **Scenes**, which builds on Auto Cull's scoring.
4. **People and Auto keywords** last, since they bring model downloads and the most
   new stored data.

## What isn't done

- **Auto Cull on 0.49.0:** I haven't tested RAW+JPEG stacks, a NAS folder, thousands of
  photos, narrow windows, or Windows and macOS. The French strings are my drafts.
  Undo leaves behind the sidecars Apply created, with the original values inside. It
  isn't rebased on the latest 0.49 point release yet.
- **Scenes:** the first build is slower than my 3 second target. A file edited after it
  was scored keeps its old score until it's scored again.
- **People:** download URLs and pins unverified, small test set only. The closed-eyes
  detector can't tell shut eyes from a downward glance, so it's experimental and off,
  and its weights have no stated licence, so the app doesn't download them.
- **Gemini:** needs your key and a network, results vary by model, critiques are advice.
  Costs and terms are between you and Google.
- **Auto keywords:** English only, a 1.8 GB model, no per-keyword confidence.
- **Statistics:** the Catalog tab reads stored state, so numbers lag a running job by a
  progress tick.
- **Platforms:** I develop and run this on Linux. I haven't run these features on macOS
  or Windows.
