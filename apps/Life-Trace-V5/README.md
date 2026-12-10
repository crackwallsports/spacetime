# Life Trace · Stream V5.0.0-alpha.50 (Inline Search Shortcut)

This is a pre-release experiment for structured Point records. The planned stable release is V5.0.0.

The iPhone layout now aligns Point times and text with their Range columns, keeps Point and Range editors inside the visible screen when the keyboard opens, and focuses and isolates Note search on mobile.

V4 is a structural rewrite around a small set of primitives:

- **Stream** — the derived life stream.
- **Switch** — start a State at a point in time.
- **Stop** — stop recording from a point in time.
- **Range** — derived automatically between adjacent Switch / Stop events.
- **Point** — a note at one moment.
- **Note** — free text attached to a Point or Range.
- **Boundary** — the time of the event that starts the Range on its right.

The app no longer stores `ranges + current` as primary truth. It stores structural events and derives the Stream from them.

Transaction Points support per-record ISO currency codes, selectable when creating or editing a transaction. New records default to CNY; amounts are stored as integer minor units and formatted using each currency’s decimal-place rules. Records in different currencies remain separate and are not converted or combined into a single total.

## Main interaction

### Now

- Tap a State: `Switch` now.
- Long-press a State: retroactive `Switch` (5m / 15m / 30m / 1h / exact time).
- `Stop recording`: adds a Stop event.
- `+ Point`: adds a Point Note to today, using the current clock time.

### Stream

- Tap a Range State: choose another State; the change is immediate and undoable.
- Tap a Range Note: edit it inline.
- Tap `···`: insert a historical Switch, clear this Range, or merge it into the previous Range when a Boundary is visible.
- **Clear this Range** means: this interval becomes **Unrecorded**, and its Range Note is removed. A confirmation explains this before clearing; the action can be undone.
- **Merge with previous** removes the divider between the two Ranges, so the previous State or Unrecorded period continues. Their Range Notes are combined.
- Tap a Point Note: edit its text or delete it. Its time is shown on the Stream and is not changed from this editor.
- Use a Range's `···` menu to insert a Point Note with a specific date and time inside that Range; it saves automatically and can be undone.
- Search Range and Point Notes from the magnifying-glass button or with `⌘F` / `Ctrl+F`.
- On desktop, click a Range start time or Boundary to adjust its time, or drag it vertically to move it quickly; release to commit.
- On iPhone, tap a Range start time to open its time control. A Boundary needs a long press; drag to adjust it, or release without moving to open the time control. Short Boundary taps and vertical swipes do not change a time.
- Boundary controls only adjust the event time. They do not delete or merge records.

## Date navigation

To keep Stream navigation quiet and avoid horizontal scrolling:

- narrow/mobile layouts show the latest **3 days**;
- wider layouts show the latest **7 days**;
- all older dates are opened through **History**, using a date picker.

When an older day is selected, the History button displays that selected date.

## State lifecycle

A State used in history no longer has to occupy the live Switch strip forever:

- unused States may be deleted;
- States used by historical events may be **hidden / shown**;
- the built-in Undefined State remains available but can still be renamed and recolored.

## Data model

Export schema: `4`.

```json
{
  "version": 4,
  "states": [],
  "events": [
    {"id":"ev_...","type":"switch","at":0,"stateId":"st_focus","tzOffset":240},
    {"id":"ev_...","type":"stop","at":0,"tzOffset":240}
  ],
  "points": [],
  "rangeNotes": {},
  "settings": {}
}
```

`Range` is derived from adjacent structural events, so inserting, deleting or moving a Switch naturally rebuilds the Stream.

Timezone offsets are retained on newly created Events and Points for future analysis/export. Current rendering still follows the device's local calendar.

## Migration

V1, V2 and V3 data are migrated automatically on first V4 load. The V4 store uses a new localStorage key, so the older store is not overwritten during migration.

## PWA

The Service Worker uses a local-first app-shell strategy:

- cached UI loads immediately;
- a fresh copy is fetched in the background when online;
- the next launch receives the refreshed shell;
- data remains local in localStorage.

Data is scoped to the browser origin. Before moving from localhost to a deployed domain, export a JSON backup; import it after opening the deployed app.

## Local test

```bash
cd life-trace-stream-v4
python3 -m http.server 8080
```

Open:

```text
http://localhost:8080
```

For iPhone/PWA installation, deploy the directory over HTTPS and use Safari → Share → Add to Home Screen.

## Mac companion and iCloud increment files

The native Mac companion reuses this same web UI inside WKWebView and adds the Life Trace app icon, local reminders with **Record Point** and **Switch State** actions, and iCloud Drive file exchange. The compact menu bar focuses on opening the app, checking sync, and reminder settings; reload, folder selection, and restart remain under **More**. Reminder actions open the app directly at the Point editor or State controls. The Settings sheet shows the latest sync result, pending local changes, and unresolved conflicts. It does not run a network server.

Build on a Mac with Xcode installed:

```bash
./macOS/build-app.sh
```

Open `build/Life Trace.app`, then choose a folder inside iCloud Drive when prompted. Keep these two files in that folder:

- `Mac增量.json` — rewritten by the Mac app every ten minutes, after the web view loads, and when manually requested.
- `iPhone增量.json` — downloaded by the iPhone web app when you choose **Export Increment**; move/replace this file in the same iCloud folder using Files.

On iPhone, use **Import Increment** and select `Mac增量.json` in Files. The Mac companion checks `iPhone增量.json` every ten minutes (and after the web view loads), then prompts before applying unseen changes. Its menu shows the latest check result. Once imported, a device receipt prevents the same operations from being applied or prompted again. If both devices changed the same record since their last exchange, the import preserves both versions in a conflict panel; Points can also be kept as two separate Points. Incremental sync includes Future plans, including creation, edits, and deletion. Full JSON export includes the full Future plan list: **Merge** adds new plan IDs and reports changed same-ID plans as conflicts while keeping the local copy; **Replace** restores the complete exported state. Sync schema 3 adds plan operations; rebuild the Mac companion from this source before exchanging plan increments with it. The app still accepts schema 1 and 2 increments. New sync starts from the current local history on each device; older history is not copied automatically.

Note editors include an inline expand control. On narrow screens, text inputs use at least 16 CSS pixels to prevent iOS Safari from zooming the page when a field receives focus.

The Mac app needs notification permission for its local reminder. Reminder actions open the app at the relevant Point or State controls. macOS Focus and notification settings can still suppress notifications. iCloud Drive may take time to propagate a file between devices; use the fixed files as the exchange point, not as an instant live sync.
