---
layout: default
title: Status screens
nav_order: 11
description: "What each two-line status screen on a key or dial means and what to do next."
---

When a key or dial cannot show a current reading, it shows a two-line status screen. The first line names the condition; the second names the next step. [Troubleshooting](troubleshooting.html) has the full repair path for each screen.

A status screen never changes saved settings. The selected reading, its label, colors and every other setting stay as they were. **Pick a sensor** clears when you pick a reading, and **Sensor missing** when this Mac reports the saved reading again or you pick another. **No value now** is not a fault: see [A reading with no value right now](#a-reading-with-no-value-right-now). **Bridge failed** and **Needs macOS** last until the plugin restarts. Every other screen clears by itself on the first read that produces a current reading.

![Seven key status screens: Reading sensors / please wait, Source busy / retrying, Sensor missing / pick again, No sensor data / copy report, Bridge failed / reinstall, Tahoma needed / Open Font Book, and Source error / copy report](assets/img/status.png)

*Production-rendered status screens with sample scenarios, drawn with 1.0.2. Status screens use fixed colors, so the theme does not change them. Since 1.2 the second line of **Source busy** reads check again, and of **Bridge failed** reads reopen Stream Deck.*

## Key screens

| Key shows | Looks like | What it means | What to do |
| --- | --- | --- | --- |
| **Reading sensors** / please wait | Blue clock | No reading has arrived yet: the first read since reading started is still out, the source of this key's reading has not answered yet, or the Mac just woke from a sleep longer than 15 seconds and the first read after the wake is still out. CPU usage, **Busiest core**, the usage of each core and the network and storage rates need two reads, so they show it for about a quarter second after reading starts, and for one read after any sleep, after a failed read, or when the network interfaces or drives they count change. A calculated reading shows it while one of its readings does. It also returns if every reading lapses or fails before the first SMC read of that session has answered. | Wait for the first read; you do not have to press anything. If it has still not finished after 15 seconds, the key changes to **Source busy**, or to **No sensor data** after a wake. |
| **Source busy** / check again | Amber clock | 15 seconds after reading started, the first read has still not finished: no system counter read has succeeded and at least one source has not answered. | Choose **Check again**. If it stays, choose **Copy support report** under **Advanced**, **Support** first, then quit and reopen the Stream Deck app, which restarts the plugin. |
| **No sensor data** / copy report | Amber warning triangle | No reading is current: every reading failed, was withheld or expired. When the sources stop answering while the Mac is awake, the last values stay up until they are 15 seconds old, and then this shows. | Choose **Check again**. If it stays, choose **Copy support report** under **Advanced**, **Support** and file an issue. |
| **Tahoma needed** / Open Font Book | Fixed image: blue square outline above the two lines | macOS did not return Tahoma Bold. Readings are hidden until it is available. The screen is stored as pixels, so it draws without the font. | Install Tahoma Bold in Font Book, or turn it on. The screen clears on the next read; **Check again** only makes that read happen at once. See [Keys show Tahoma needed](troubleshooting.html#keys-show-tahoma-needed). |
| **Bridge failed** / reopen Stream Deck | Red warning triangle | The native reader for this processor could not be used. The result is kept until the plugin restarts. | Quit and reopen Stream Deck. If it persists, remove Mac Sensors and install it again. See [Removing](installation.html#removing) and [Keys show Bridge failed](troubleshooting.html#keys-show-bridge-failed). |
| **Source error** / copy report | Red warning triangle | A read failed in a way no other screen covers. Known causes: the native reader's clock returned no usable time, or the other sources answered but the system counter read failed, so the font check that runs with it could not run. | Choose **Check again**. If it stays, copy a support report first, then quit and reopen the Stream Deck app, and file an issue. |
| **Needs macOS** / check requirements | Red warning triangle | The Node runtime that started the plugin is not macOS on arm64 or x86_64. With the runtime the Stream Deck app supplies, this screen is not expected. | Check [Installation and requirements](installation.html), then copy a support report. |
| **Pick a sensor** / in settings | Blue target | The key works, but no reading is selected yet. | Open the key's settings, type in the **Reading** box and choose a reading. |
| **Sensor missing** / pick again | Amber question mark | A reading is selected, but this Mac does not report it right now. | Open the key's settings. The panel says whether this Mac reports the reading. See [Keys show Sensor missing](troubleshooting.html#keys-show-sensor-missing). |

The three colors are blue `#4cc2ff` (waiting or setup), amber `#f5a623` (attention) and red `#ff5d52` (failure).

**Reading sensors**, **Source busy**, **No sensor data** and **Source error** come from the data sources (see [Data sources](data-sources.html)). **Pick a sensor** and **Sensor missing** are about this key's selection; other readings keep working. **Bridge failed** and **Needs macOS** are about the installation and the runtime. **Tahoma needed** is about the font prerequisite.

**Sensor missing** can be temporary: a reading whose last read failed shows it until a read succeeds. On a key with two to four readings, the screen appears only when every configured reading is missing; a single missing row shows its label, or **Sensor missing**, with a placeholder dash.

### A reading with no value right now

When this Mac has the reading but there is no usable value to show, the key keeps the reading's name (or your label) with a clock and one line, in its own theme and background. Nothing is wrong and there is nothing to change: the number shows again as soon as there is one.

| Key shows | Dial shows | When |
| --- | --- | --- |
| The name, **No value now** | The name, **No value now** / waiting for a value | The sensor answered with a value Mac Sensors withholds, such as a parked performance core on an M4 Pro; **GPU usage** has only read 0 since the plugin started; or a reading worked out from others waits for one of them |
| The name, **No estimate** | The name, **No estimate** / waiting for macOS | **Time to empty** while macOS gives no estimate or the Mac is not on battery; **Time to full** while macOS gives no estimate or the battery is not charging |

On a key with two to four readings, and in a dial's two and three rows, that reading's row keeps its name with a dash and the others carry on. The dial's bottom line then says **No value now**. For alerts, statistics and trend lines it counts as a gap, as a missing reading does. [Data sources](data-sources.html#freshness-and-local-history) lists which readings do this.

Detail tiles show the same screens, and **No value now** too. The Back tile keeps its return arrow on every one of them, including the fixed **Tahoma needed** image.

One screen is detail-only. The reading tiles show **No detail** / selected with a blue target, and the Back tile shows a plain Back with a left chevron, when the plugin no longer knows which reading opened the page: after a plugin restart while the page is showing, after the deck left the page without **Back** for more than about 2.5 seconds and returned to it, or after the deck was unplugged and came back on it. Press Back, then open details again ([Detail view problems](troubleshooting.html#detail-view-problems)).

<span id="screens-101-does-not-report"></span>

### Screens defined but never reported

Two more screens are defined in the plugin's status set, but no read reports either of them.

| Screen | Looks like | Panel sentence | What happens instead |
| --- | --- | --- | --- |
| **Access denied** / copy report | Red lock | "macOS denied a read. Choose Copy support report under Advanced, Support." | When the SMC service cannot be opened, the SMC readings are left out, the system counters keep working, and the support report records the error under `sourceErrors`. |
| **Not updating** / check again | Amber clock | "No recent measurement is available. Choose Check again." | A reading older than 15 seconds is removed instead of being held, so no source is ever reported as not updating. |

If you see either of them, copy a support report and file an issue.

## Dial screens (Stream Deck +)

Dials show the same states in the touchscreen's title and value lines:

| Dial title | Dial value | Notes |
| --- | --- | --- |
| Reading sensors | please wait | Also for a reading whose source has not answered yet, and for CPU usage and the rates for one read after a sleep |
| Source busy | check again | |
| No sensor data | copy report | |
| Tahoma needed | Open Font Book | Fixed image, like the key screen |
| Bridge failed | reopen Stream Deck | |
| Source error | copy report | |
| Needs macOS | check requirements | |
| Mac Sensors | rotate to pick | No reading selected yet; the bottom line says "or use the settings panel" |
| Sensor missing | waiting | The saved reading is not reported right now; the bottom line says "reselect in settings" |
| The reading's name | No value now | This Mac has the reading, with no value right now; the bottom line says "waiting for a value" |
| The reading's name | No estimate | **Time to empty** or **Time to full** without an estimate; the bottom line says "waiting for macOS" |

On a dial with **Background** set to **Tint**, **Outline** or **Clear**, these screens show their text without the empty range bar; **Glass** keeps it as a faint groove. See [Background](sensor-dial.html#background).

While a dial shows a status screen or **Sensor missing** / **waiting**, turning it does not change its reading. A temporary dropout therefore cannot move the dial off the saved reading, and the dial recovers by itself when the reading returns. **No value now** and **No estimate** do not hold the dial: a turn or the next auto cycle step moves it on to a reading that has a value. A small **pinned** or **cycle paused** label on a live dial is not a status screen; see [Dial controls and presets](dial-controls.html).

Dials joined into a [strip display](strip-display.html) show the same two lines on every dial of the strip, in place of the graph, while the source is down. Turning, pushing or touching them does nothing until the readings return; then the strip comes back as it was. **Reading sensors** is the exception: the strip keeps its panes and shows *unavailable* where a value would be, or *please wait* where only some of its readings are still on their way. A **Sensor Control** key still works. If you have the strip's settings open, its preview shows the same message. A single reading keeps its place in the strip, with its name and *no value*, *no estimate* or *not found*.

Checks of these faces and of dial gestures on a physical Stream Deck + are pending; see [Hardware compatibility](hardware.html).

## In the settings panel

The header of a Sensor Reading or Sensor Dial panel shows the reading's name and, on its last line, the data state. A missing reading keeps its name there too, or reads *Saved reading* when its name is not known:

| Header says | When |
| --- | --- |
| Connecting to the plugin | The panel has opened and the plugin has not answered yet |
| The plugin is not responding | No answer came within 3 seconds |
| No sensor data | The key or dial shows any status screen, including **Reading sensors** and **Tahoma needed**; the message below names the cause |
| Mac sensors ready | Readings are available and no reading is selected yet |
| Saved reading not found | The selected reading is missing |
| No value right now | This Mac has the selected reading, but no usable value for it at the moment |
| Live · Mac sensors | The selected reading has a current value |

A message under the header explains the state. When there is something to fix, the fix is a button in it:

| The message is about | It says | Buttons |
| --- | --- | --- |
| A status screen | That screen's panel sentence (below), then "Your reading and every setting stay saved. Display settings can still be changed; they apply when data returns." With no reading selected, the second line is "Readings appear under Reading once data returns." | **Check again**, **Sensor setup** |
| The selected reading is missing | "The key keeps the saved reading with its label and colors. This Mac does not report it right now; it shows again when this Mac reports it." (On a dial it says "The dial keeps".) | **Reload sensor list**, **Pick another reading** |
| The selected reading was saved on another Mac model | "This reading was saved on another Mac model (Mac16,1), so this Mac cannot show it. The key keeps it, with its label and colors, until you pick the matching reading here." with the model it was saved on. (On a dial it says "The dial keeps".) | **Pick another reading** |
| The selected reading has no value right now | What the key or dial shows, then why, for example "This Mac has the sensor, but it has no usable value to give right now. It shows again as soon as there is one; you don't need to change anything." | None |
| The plugin answered with an empty reading list | "This Mac reports no readings right now." | **Sensor setup** |
| The plugin is not answering the panel | "The Mac Sensors plugin is not answering this panel. Settings you change here are still saved; restarting the Stream Deck app restarts the plugin." | None |

Panel sentences for each status screen:

| Screen | Panel sentence |
| --- | --- |
| Reading sensors | "Readings appear after the first successful sample." |
| Source busy | "The first read has not finished after 15 seconds. Choose Check again." |
| No sensor data | "No readable sensors were found. Choose Copy support report under Advanced, Support." |
| Tahoma needed | "Install Tahoma Bold in Font Book, then choose Check again." |
| Bridge failed | "The native reader could not load. Quit and reopen Stream Deck; if it still fails, reinstall Mac Sensors and choose Copy support report." |
| Source error | "The sensor source could not be read. Choose Copy support report under Advanced, Support." |
| Needs macOS | "The Node runtime is not macOS on arm64 or x86_64. Open Installation and requirements in the docs." |

What the buttons do:

- **Check again** and **Reload sensor list** ask the plugin for a new read and a fresh answer, while a Sensor Reading key, Sensor Dial or detail tile is visible. If the answer is the same problem, one line says so with the time and your **Read every** value, for example "Checked again at 14:02:31: no change yet. The plugin also reads sensors every 1 s on its own."
- **Sensor setup** opens the **Sensor setup** steps under **Advanced**, **Connection**: pick a reading under **Reading**; if no readings appear, choose **Check again** or **Copy support report** under **Advanced**, **Support**; if Tahoma is missing, install Tahoma Bold in Font Book and choose **Check again**.
- **Pick another reading** moves to the **Reading** search box. Nothing is saved until you choose a reading.

The reload button beside the **Reading** search box, labeled "Reload the sensor list", reloads the list from the latest read without starting a new one.

## Recovery

A status screen does not require removing the key. While a Sensor Reading key (including the Back tile), Sensor Dial or detail tile is visible, the plugin keeps reading at the **Read every** interval:

- Every read asks the system counters and the SMC again, and the health source at most every 1.5 seconds. A source that failed is asked again on its next read, and the other sources keep serving meanwhile. One exception: SMC readings wait for the first successful system counter read, which carries the font check. Until then keys show **Source error**, or **Source busy** if a read is still out after 15 seconds.
- If the SMC connection breaks, the next read opens it again.
- The font check runs on every system counter read, so **Tahoma needed** clears on the first read after Tahoma Bold is available, without **Check again**.
- A read that starts while a status screen shows never waits more than 100 ms for a slow source, so readings return at most 100 ms after their own source answers.
- A page you return to after no Sensor Reading key, Sensor Dial or detail tile was visible anywhere for 2 seconds starts reading again and shows **Reading sensors** until its first read completes. A page change, opening sensor details or pressing Back inside those 2 seconds shows readings at once ([When reading starts and stops](data-sources.html#when-reading-starts-and-stops)).

**Bridge failed** and **Needs macOS** do not recover by themselves; the result is kept for the life of the plugin process. For **Bridge failed**, quit and reopen Stream Deck; a load failure alone does not establish whether a file is damaged, missing or blocked. **Needs macOS** means the Node runtime is not a supported macOS one, which a restart does not change; see [Installation and requirements](installation.html#system-requirements).

## Where to go next

- [Troubleshooting](troubleshooting.html) has the full repair path for each screen.
- [Data sources](data-sources.html) explains the three sources behind these screens, freshness and sleep.
- [FAQ and privacy](faq.html) answers common questions about readings and support reports.
