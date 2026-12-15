<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/hero-dark.png">
    <img src="assets/hero-light.png" alt="Updraft. Say it. It's already happening." width="100%">
  </picture>
</p>

<p align="center">
  <a href="#get-started">Get started</a> &nbsp;·&nbsp;
  <a href="#what-you-can-say">What you can say</a> &nbsp;·&nbsp;
  <a href="#how-it-works">How it works</a> &nbsp;·&nbsp;
  <a href="#safety-and-privacy">Safety and privacy</a>
</p>

<br>

Most assistants wait for you to finish, think it over, then begin. Updraft begins while you're still talking.

Ask it to open an app and the app is open before you reach the end of the sentence. Change your mind halfway through and it changes course. When you're done, and only then, it answers out loud.

<p align="center">
  <img src="assets/demo.gif" alt="Illustration: a spoken request for a packing list, with the note being written while the sentence is still being said" width="86%">
  <br>
  <sub>An illustration of how a request unfolds.</sub>
</p>

## It works beside you

Updraft has its own cursor. It clicks and types straight into the app it's working in, so your mouse stays yours and you can carry on with something else.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/pointer-dark.png">
  <img src="assets/pointer-light.png" alt="Two windows side by side: you writing in one, Updraft ticking off a list in the other, each with its own cursor" width="100%">
</picture>

## It shows you

Ask how something works and Updraft draws on your screen: a circle around the right button, an arrow to the next step, or a whole diagram on a clean sheet. The rest of the time, all you see is a small arch and a cursor.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/sketch-dark.png">
  <img src="assets/sketch-light.png" alt="A hand-drawn style diagram: seed, seedling, tree" width="100%">
</picture>

## It asks first

Sending, deleting, buying, changing accounts and running commands all wait for your click. Updraft can't press its own Allow button.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/approval-dark.png">
  <img src="assets/approval-light.png" alt="An approval card reading: Ready to send. Send 'Running ten minutes late' to Sam in Messages. Don't do it, or Allow once." width="100%">
</picture>

## What you can say

| | |
|:--|:--|
| **Do** | "Open Notes and start a list called groceries" |
| **Show** | "Circle the button that exports this" |
| **Explain** | "Map out the water cycle on my screen" |
| **Read** | "What does the end of this document say?" |
| **Arrange** | "Put Safari on the left and Notes on the right" |
| **Watch** | "Tell me when this download finishes" |
| **Repeat** | "Save that as my study setup" |
| **Stop** | "Stop" |

## Get started

You'll need a Mac with Apple silicon running macOS 26 or later, Xcode, and [Claude Code](https://claude.com/claude-code) signed in to your Claude plan. There is no API key to set up.

```bash
./build.sh
open Updraft.app
```

Updraft then asks for three permissions:

| Permission | Why |
|:--|:--|
| Screen Recording | To see what you see |
| Accessibility | To click and type. On macOS 27.3 this is called **System & App Protection Override** |
| Microphone | To hear you |

Press **Control Space** to open or close it. Click the arch to turn the microphone off or on, drag it to move it, and right-click it for everything else. The first launch also downloads the voice, about 240 MB.

## How it works

```mermaid
flowchart LR
    You([You, talking]) --> Ear[On-device<br>transcription]
    Ear -- "the sentence so far" --> Claude
    Screen[Screen pictures] --> Claude
    Claude -- "each step as it's written" --> Hands[Cursor and keyboard]
    Claude --> Pen[Drawing]
    Claude -- "once you've finished" --> Voice[On-device voice]
    Hands --> Screen
```

Three things make it feel quick:

- **It doesn't wait for the sentence.** Speech is passed on as you say it, and anything clear and easy to undo starts right away. Apps you name open without asking the model at all.
- **It doesn't wait for the plan.** Each step runs the moment Claude finishes writing it, while the next is still being written.
- **It knows when you've finished.** Claude judges whether your words sound complete, so a half-formed thought gets more time than a question.

<details>
<summary><b>Where things are</b></summary>
<br>

| File | What it does |
|:--|:--|
| `Brain.swift` | Keeps one Claude Code process open and serves it tools over the same pipe |
| `AppModel.swift` | Turns, live speech, approvals, routines and background watching |
| `Hands.swift` | The separate cursor, typing, and reading windows |
| `Screen.swift` | The live screen stream |
| `Microphone.swift`, `Voice.swift`, `Kokoro.swift` | Hearing, turn-taking and speaking |
| `Views.swift` | The arch, the cursor and the drawings |
| `Artwork.swift` | Every picture on this page, drawn from the app's own shapes |

Run the quick checks with `Updraft.app/Contents/MacOS/Updraft --check`. It makes one small request to Claude.

</details>

## Safety and privacy

**What leaves your Mac:** pictures of your screen, the text of windows you ask about, and the words you say, all sent to Claude. Your voice recording isn't: speech is turned into text on your Mac.

**What Claude can't see:** common password managers are hidden from it and off limits by default.

**What's kept:** routines and things you ask it to remember, in a folder on your Mac. A list of what it did stays in Settings until you quit.

Updraft can control your whole Mac, so keep an eye on it. Its checks catch the risky actions they recognise, and they can miss one.

## Known limits

- It sees pictures rather than live video, so fast games and video editing are a stretch.
- Double clicks, drags, scrolling and some apps borrow your real cursor for a moment, then put it back.
- Everything you ask counts toward your Claude plan.

## Credits

Built with [Claude](https://claude.com). Spoken replies use [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) through [FluidAudio](https://github.com/FluidInference/FluidAudio), both under Apache 2.0.

<br>

<p align="center">
  <img src="assets/icon.png" alt="" width="56">
  <br>
  <sub>Updraft is an independent personal project. It isn't made, sponsored or endorsed by Anthropic.<br>Claude is a trademark of Anthropic.</sub>
</p>
