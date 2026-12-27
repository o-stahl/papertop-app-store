# How some of the apps work

The larger rules and file formats of the apps that came from Papertop itself, for someone who wants to change one. The rest is in each app's `main.js`.

## Games

Each board game keeps a won and lost tally in its storage and notifies on a win. The word games share the kit's word list (`words`, 274,137 lowercase words).

**Backgammon.** Full rules against the computer (entering from the bar, hitting, the larger-die rule, doubles, bearing off; single, gammon, backgammon), no doubling cube. Tap a checker to see where it can go, including moves using both dice.

**Checkers.** English draughts (compulsory captures, multiple jumps one hop at a time, a crowned man stops), 80 plies without a capture or a man moving is a draw. The search runs in a worker too.

**Chess.** Full rules (castling, en passant, promotion with a picker, check, mate, stalemate, fifty moves, threefold repetition, insufficient material). The engine is one function used on the page for the rules and in a Web Worker (made from its own source) for the search: alpha-beta with quiescence, iterative deepening and a time limit per level. Play White, Black or take turns; the board flips for Black. Take back, captured pieces, and a move list on wide windows. The pieces are drawn in SVG.

**Guesswork.** Guess a five-letter word in six tries. A daily word (the same for everyone on a date, puzzle #1 on 1 January 2026, progress in `papertop:wordguess-daily`) and unlimited practice; 822 common answers, guesses checked against the word list. Hard mode, stats with streak and guess distribution, and Share, which copies a text grid (■ ▨ □). States differ by pattern as well as colour.

**Hangman.** 435 common words in 11 categories; the figure is drawn stroke by stroke; one hint a word, which shows a letter and costs a miss (none on the last chance).

**Knockout.** 8-bit boxing seen from behind your boxer, a career against six opponents (Pip Tambor to The Iron Countess), then title defences that get faster and tougher. Each punch has a tell; dodge (←/→) anything, block (↓) all but uppercuts and haymakers. Z/X punch to the body, with ↑ held to the head; each opponent guards differently. Hitting during a wind-up, or right after a dodged punch, earns a star (up to 3) for an unblockable star uppercut (Space). Hearts are stamina: a blocked punch costs one, a hit three, a dodge gives one back; at none you can only defend for a moment. Knocked down, mash punch to get up before ten; three knockdowns in a round is a TKO; three 60-second rounds, then the judges' points. P pauses; the touch pad shows on touch screens. In game full screen held sideways the dodges and block go to the bottom left and the punches to the bottom right, beside the ring, and the numbers stack at the top left.

**Mahjong.** Solitaire on the Turtle (144), Pyramid (82) or Little (34) layouts. Deals and reshuffles are made by taking the layout apart in free pairs, so they can always be cleared. Hint, Shuffle, Undo; tile faces are drawn. On a phone the board fits the width, with a zoom button.

**Nonogram.** Generated pictures in 5×5, 10×10 or 15×15, kept only when a line solver can finish them (one solution, no guessing). Drag to fill a line, Mark to rule cells out, optional mistake check.

**Reversi.** Full rules with passes; the computer (in a worker) weighs squares and mobility and plays the last 12 squares perfectly on Hard. Board and discs match Checkers.

**Salpakan.** The Filipino Game of the Generals. 21 pieces a side on a 9 × 8 board, ranks hidden; an arbiter settles each challenge and says only who lost (equal ranks both go, the Spy beats officers but not Privates, anything takes the Flag, a Flag taking the Flag wins). Win by taking the flag or bringing yours to the far row (surviving one reply if it lands beside an enemy). Arrange your pieces first (swap by tapping two squares or dragging). The computer only sees your ranks through challenge results. The ? button explains the rules and ranks.

**Word Dice.** Find words in a 4×4 (3 letters and up) or 5×5 (4 and up) grid of letter dice in three minutes. Papertop’s own dice: faces in proportion to how often each letter appears in 3- to 8-letter words of the word list, one face each for J, K, Q, X and Z (about 150 words on a 4×4 board and 260 on a 5×5, on average); Qu is one face. Drag across dice, tap them one by one, or type (the path is found for you). Scoring 1/1/2/3/5/11 by length. The clock runs only while the window is active; Pause covers the board. Boards with too few words are reshaken. At the end every word on the board is listed, the missed ones dashed. Best score per size.

## Flashcards

`.deck` files in `~/Documents/Flashcards` (a sample deck on first run), spaced repetition (SM-2 with learning steps), CSV import and export, stats.

## Radio

Internet radio from radio-browser.info (only https streams that aren't HLS). Popular, Trending, Browse by genre or country, search, favourites and recently played (`papertop:radio-*`).

## Whiteboard

A diagram and mind-map board; `.board` files (`papertop-board` version 2; version 1 arrows load as straight connectors). An endless graph-paper canvas with rectangles, rounded rectangles, ellipses, diamonds, pills, parallelograms and cylinders, sticky notes, free text and a pen. Every shape has a centred, wrapping label (a new shape starts editing; double-click, Enter or F2 edits; typing on a selected shape replaces it). Hovering or selecting a shape shows its connection points; drag from one to another shape's point to connect them (`{ from: { id, port }, to: { id, port } }`, `auto` picks the facing side), and connectors stay on those points when shapes move. Connectors are elbow (default, routed around both shapes), straight or curved, with arrowheads, dashes and a label. Mind-map keys: Tab adds a connected child, Enter a sibling; four quick-add arrows around a selected shape add a connected copy that way. Select, resize, snap, arrange, copy/paste (connectors relinked), undo, export PNG or SVG.

## Piano

A small multitrack music editor. Songs are `.tune` files, saved where you pick (`~/Music` to start with).

- **Tracks**: each has a name, colour, instrument (Keys, Lead, Bass, Pad, Pluck, Drums), volume, mute and solo, and an overview lane with the playhead. New songs start with a two-bar drum beat and an empty Keys track.
- **Piano roll** for the selected track, FL-style: click to place a note (last used length), drag to move, drag the right edge to resize, right-click or right-drag to delete, double-click also deletes. Other tracks show as dashed ghost notes. The key column auditions a note; drum tracks label rows by drum. Click the ruler to set where playback starts. Snap: 1/32 to 1 bar. Zoom fits the pattern to the window and zooms in from there. Ctrl+Z undoes, Delete removes the selected note, Space plays and stops.
- **Recording** overdubs into the selected track from the on-screen or computer keyboard (A W S E D F T G Y H U J K O L P ;), with a one-bar count-in when the metronome is on. With loop on it keeps going round, so layers stack up. Quantize snaps recorded notes to the snap.
- **Sound**: Web Audio synth voices (detuned oscillators, low-pass filter, envelope) and a synthesized drum kit (kick, snare, clap, rim, toms, hats, crash from sine sweeps and filtered noise). Playback is scheduled ahead on the audio clock every 25 ms, so timing doesn't depend on timers. While the window is minimized the song plays on (and stops at its end) and the playhead isn't drawn.
- **File format**: `{ version: 2, bpm, bars, tracks: [{ name, inst, color, vol, mute, solo, notes: [{ p, s, l, v }] }] }`, with `s` and `l` in 16th-note steps. Version-1 files (`{ wave, notes: [[midi, atMs, durMs]] }`) open as one track, read at 120 BPM.

## Wiki

Reads English Wikipedia live; the only thing it keeps is your recent searches and articles (`papertop:wiki-recent`, 12 at most), in its localStorage in its App Data folder.
- **Home**: a Wikipedia nameplate, your recent searches and articles (with Clear), and the day's picks from Wikipedia's featured feed (`/api/rest_v1/feed/featured/{date}`, yesterday's when today's isn't out yet): today's featured article, most read yesterday, in the news, on this day, picture of the day. A footer credits the licences and links to donate.wikimedia.org.
- **Suggestions as you type** (`generator=prefixsearch`, with each article's short description and picture): arrow keys move, Enter opens the highlighted article or searches, Esc closes. The last row searches the full text. With the box empty, the suggestions are your recent items.
- **Search** (`list=search`): the number of results, "Did you mean …?" when Wikipedia has a spelling suggestion, matches highlighted in each snippet, word count and last edit date; 20 at a time, with Load more.
- **Articles** (`action=parse`: the rendered page and its sections, sanitized with DOMPurify, Wikipedia-only page chrome removed): Contents lists the sections; links to other articles open in Wiki, footnotes scroll to the reference, and other links (other sites, files, help pages) open in a new tab. Links to articles that don't exist yet do nothing.
- **Back and Forward** (also Alt+← / Alt+→) return to a page as you left it, scroll position included, without loading it again. `/` jumps to the search box. `launch('wiki', { article })` or `{ search }` opens straight to one.
