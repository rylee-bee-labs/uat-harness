# Walks

A walker reads one goal, opens the latest picture and chooses one action. Keep the deck,
witness and verdict away from the walker. The reviewer can read them after the attempt.

## Run a walk

Use Node, the installed harness dependencies and headless Chromium on a system with Unix sockets
and process groups. `APP` is the root of a trusted local checkout. Its start command and oracles
run as you. The browser can only contact the disposable fixture the harness starts.

```sh
node uat_body.cjs walks APP
export UAT_RUN=runs/first
node uat_body.cjs open APP --walk G1 --size phone --look dark --state full --start / --tries-name t1
```

Use a new or empty folder for each attempt. You can pass `--run DIR` on each command instead
of exporting `UAT_RUN`. All the options after `APP` are optional. Omit `--walk` for free exploration.
The size defaults to the persona's size. Without a look, storage starts empty. The state and start
path come from the goal unless overridden. `--tries-name` labels this attempt in the result.
`--minutes 30` gives a slow helper more time than the person it plays.

Append one verb to `node uat_body.cjs` per command.

| Verb | What happens |
| --- | --- |
| `see` or `see --marks` | Look again. Marks number visible controls and label the run assisted. |
| `tap X Y` or `tap 7` | Tap a picture point or the last picture's mark. A size without touch uses a mouse click. |
| `hold X Y` or `drag X Y X2 Y2` | Press and hold, or move while pressed. |
| `pick "Last week"` | Choose from the list that a tap opened. The look names its choices. |
| `scroll down 300` | Scroll down, up, left or right. Omit pixels for a partial screen. |
| `type "words"` or `key Tab` | Type at the current focus or press a key. |
| `back` or `go /path` | Use browser history. Going back past the first page is refused. Direct paths work only in free exploration. |
| `wait 2` | Wait two seconds. |
| `note "this label confuses me"` | Keep a remark with the picture you were looking at. |
| `done "my answer"` or `giveup "why"` | Record one line, verify the attempt and close the app. |

Each look gives a PNG path, whether the screen changed, settling time and remaining steps.
The top left is (0,0). One picture pixel equals one input point. A keyboard-only walker uses
keys for scrolling too. A refused command leaves the walk open. The body stops at the persona's
step or minute limit, or after 15 minutes without a command. Opening and finishing count as steps.

## Send in many players

`uat_swarm.cjs` lets helpers try all the walks and writes down who could do what.

```sh
node uat_swarm.cjs APP --run runs/swarm --player "python3 my_player.py" --name small --tries 3 --jobs 2
```

A player is any command that looks at a picture and answers with one move. It starts afresh for each
try and speaks one JSON object per line. The kit names no provider and holds no key.

| The player hears | It answers |
| --- | --- |
| First: `goal`, `you` (the persona), `hands` (how it may act), `picture` (a PNG path) and `text` | `{ "verb": "tap", "args": [195, 85], "see": "...", "why": "..." }` |
| Then after every move: `picture` and `text`, or `refused` with the reason | The next move. Add `"marks": true` to `see` for numbered controls. |
| Last: `{ "ended": true }` | Anything it wants to say about the app, as one JSON object |

`see` and `why` are optional and are kept with the move. The player never hears the outcome or the check.
Use `--walks REGEX` to match an id or title. `--look`, `--size` and `--minutes` work as they do for one walk.
Six refusals in a row, no answer for ten minutes (`--patience SECONDS`) or no last answer ends a try without counting it.
Check a player's aim on a few known spots first. Some models aim too high on a phone-sized picture and are exact
when the player shows it at double size and halves the numbers.

Every try has its own folder, `DIR/WALK/NAME-1`, with `moves.jsonl`, `result.json` and `after.json`. Repeat the
command to finish a stopped run or use another `--name` to add a second kind of player. `DIR/swarm.md` shows how many
tries passed, the middle number of steps, and what each player answered. Its last part, "What they said", gathers what
the players looked for, found hard and wished for on each walk, the most repeated first. Read a few answers beside the
hidden checks before you trust a fail: a check can be too strict.

### Let a reader judge what was said

An oracle can check what a walker did. It is a poor judge of what a walker said, because a right answer comes in many
wordings. Such an oracle prints `read:` and the app's own record, and `--reader "COMMAND"` compares the two. A reader
is any command. It starts afresh for each answer, gets one JSON object with `goal`, `outcome`, `record` and `answer`,
and answers with `{ "pass": true, "why": "..." }`. The `record` is text, just as the oracle printed it, so a reader
parses it when it holds JSON. The verdict is kept in `result.json` as `verified_by: "reader"`.
If the reader fails or babbles, the walk stays unknown. Repeat the command to ask again: no walk is played twice.
Try a reader on a few right and wrong answers before you trust it.

## See the whole grid

Run `node uat_grid.cjs APP --run runs/grid --jobs 6` to sign in once and capture every
place, look and size. Four pages run at once by default. Use `--places REGEX` to match a
name or path, `--looks dark,light`, `--sizes phone,desk` or `--state full` to narrow the run.
Repeat the same command to finish a stopped run. Use a fresh folder for a changed app or selection.

Keep the folder private. Start with `summary.md`, compare pictures in `sheets/` and check
`twins.md` for shared addresses or identical screens. Each line in `grid.jsonl` links to a
first screen or explains why it could not open. Layout uses the first look at each size.
Axe and look leaks use the first size in each look. Missing checks mean unmeasured.
Bytes count encoded response bodies. A null settling time means text, height or fonts
did not settle within eight seconds or a response was still pending. The sheet labels the
picture “Not measured”. It helps diagnose the delay and stays out of measurements and twins.

## Add one folder to an app

Use [the counter](../fixtures/tiny-app/uat/) as a working example. Leave production code alone.
Put the following files under `uat/`.

### settings.json

```json
{
  "fixture_id": "project-home-play",
  "start": ["python3", "uat/serve.py"],
  "enter": "/.well-known/uat-enter",
  "states": ["full", "quiet", "rough"],
  "looks": [{ "name": "dark", "storage": { "ph_theme": "dark" } }],
  "sizes": [
    { "name": "phone", "width": 390, "height": 844, "touch": true },
    { "name": "tablet", "width": 800, "height": 1280, "touch": true },
    { "name": "desk", "width": 1280, "height": 800 }
  ],
  "places": "uat/places.json"
}
```

The kit runs the `start` argument list from the app root in its own process group.
Bind only to 127.0.0.1 on the free port supplied in `UAT_PORT`. Fill the fixture with synthetic
data for `UAT_STATE` (first listed state by default). Keep mutable data in `UAT_STATE_DIR`,
an empty scratch folder. Once ready, answer `GET /.well-known/uat-fixture` with a JSON object
containing `fixture_id` and `nonce`. Echo the exact value of `UAT_NONCE` as the nonce.
A mismatch or no answer within 90 seconds means NOT RUN. Shutdown sends SIGTERM to the group,
then SIGKILL after five seconds if needed, and deletes the scratch folder.

The selected look seeds localStorage on this origin before the first page loads. The optional
`enter` GET path signs in a made-up owner and redirects to `/`. It defaults to `/`.
The browser then visits the requested start path. In `places.json`, list each reachable page
once, for example `[{"name":"Home","path":"/","what":"See today's work."}]`.

### decks/*.md

Use plain key and value lines between the fences and a unique ID per goal. An ID names a folder: it starts with a
letter, a digit, `_` or `-`, and may hold dots after that.

```md
---
personas: [phone-first-timer]
writes: true
---
## G1 · Add one
Increase the counter by one.
**You'll know it worked when:** the stored count is one higher.
**Oracle:** count
**State:** full
**Persona:** daily-owner
**Start:** /
```

Only the paragraph before the first bold line goes to the walker. Write a goal in everyday
language without selectors or directions. The outcome is required. All other bold lines are
optional. The first deck persona defaults to `phone-first-timer`. A goal may override it with
`daily-owner`, `keyboard-only`, `tablet-evening` or `phone-first-timer`.
Each [persona](../personas/) sets size, hands, steps and minutes. The writes declaration
describes intent. Only the kit's nonce-checked loopback origin gets write access.

### oracles/NAME

Make this file executable. Both endings run it from the app root while the fixture is alive,
with `UAT_ORIGIN`, `UAT_STATE_DIR`, `UAT_STATE` and the one-line `UAT_ANSWER`. `UAT_PAGE` is JSON with
the last page's `address`, `title` and device `storage`, and `visited`, the address after each step that changed it,
or `null` if it couldn't be read. A reload, or an address only passed through, isn't in `visited`. Check the fixture's state independently of the walker's notes. Print exactly one line such as `pass: stored 2`,
`fail: stored 1` or `unknown: no count available`. When the walker had to say something, don't match its words:
print `read: ` and what is true, such as `read: {"count": 2}`, and let a [reader](#let-a-reader-judge-what-was-said)
compare the two. Without an oracle, the result is unknown
and keeps the outcome for a judge. An exhausted budget records which limit ended the attempt.

## Review the private run

Keep the entire run folder local. `private/` holds the PNGs. `steps.jsonl` links pictures and
records the action, target, accessibility tree, address, errors, failed and refused requests.
The witness samples pixels for the first change and waits for 400 ms of stillness. A null
settling time means the screen kept moving. At each address change it records page and screen
heights, sideways overflow, targets under 24 pixels, possible clipped or covered text and axe
findings. `result.json` records the verifier, reason, answer, step count, time, backtracks,
unchanged taps, notes and simulated coverage. Physical devices and real assistive technology
remain unknown.
