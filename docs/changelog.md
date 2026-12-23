---
layout: default
title: Changelog
nav_order: 15
description: "Changes in each Mac Sensors release, newest first."
---

## 1.2.0.0 - 2026-12-23

Sensor Dials can join into one graph across the touch strip, keys and dials get backgrounds, and every reading name fits on a key. This release also holds the work planned as 1.1.0, which was not published.

- **Strip display** on a Stream Deck + or + XL: one graph across the dials, or two with **Equal split**. A graph is **Trend**, **Area**, **Compare**, **Lanes**, **Heat**, **Group**, **Ambient**, **Meters** or **Events**, over the last 1, 5 or 15 minutes. See [Strip display](https://docs.slawrensen.com/mac-streamdeck/strip-display.html).
- **Build screens** proposes graphs from this Mac's sensors, and **Make the strip** creates them. A whole strip keeps up to eight screens and shows one at a time.
- Sensor Reading keys and Sensor Dials have a **Background** setting. **Glass**, **Tint**, **Outline** and **Clear** let a picture set in the Stream Deck app show behind the readings. **Stars**, **Dusk** and **Nebula** draw the plugin's own picture across the whole deck, with **Stars** and **Sky color** to tune it. **Words in the accent color** colors the names on Glass, Tint and Outline.
- **Advanced → Shared defaults** sets one **Background** for every key, dial and strip that has none of its own.
- **Time window** on a key's sparkline or a two-row dial: 1, 5 or 15 minutes. History is capped at 2 MiB plus a separate 768 KiB for Group and Ambient strip graphs.
- A reading keeps its own unit and decimals wherever it shows, set once under **Reading**.
- Each reading on a key or dial can have its own limits, with **Alert after**, **Clear by** and **Snooze lasts**. Limits keep the unit they were typed in, so a later **°F** switch converts them.
- **Advanced → Calculated readings**: the sum, average, lowest or highest of 2 to 8 readings, or the difference or ratio of two.
- A **Sensor Control** key can **Snooze alerts**, **End alert snooze** and drive a strip: its screens, its time window, the highlighted reading and **Strip: inspect (pause the view)**.
- **Page layout** keeps chosen cells of a detail page empty, and detail filters take `|`: `cpu | fan` lists every reading either pattern matches. A custom detail list keeps each label and color on its own reading.
- Every reading name fits whole on a key at its smallest label size: **Perf core 12**, **Super core 6**, **Mac average**, **Network in**, **Disk available**. **Wi-Fi** and **SSD** replace Airport and NAND. Readings are listed by group and in number order.
- On Mac17,9 with the M5 Pro, **Battery hottest** and **Battery gauge** are new readings. A 15-core M5 Pro is no longer treated as the measured 18-core one, and its averages cover the cores it has.
- A sparkline never records a value the sensor did not send again, so a held reading draws a gap instead of a flat line.
- **Bridge failed** and **Source busy** name the same first step on the key and in the settings panel.

Compatibility:

- This release only adds settings, and saved keys and dials keep their readings under the new names. **Use it everywhere** (**Advanced → Shared defaults**) is the one button that removes fields: each key's, dial's and strip's own **Background** and **Words in the accent color**.
- Going back to 1.0.2 ignores the new fields: every key and dial draws the theme's background, keys draw recent samples and alert only from the first reading's **Warn at** and **Critical at**, joined dials show their own readings, and calculated readings show **Sensor missing**.
- Requirements are unchanged: macOS 13.5 or later and Stream Deck 7.1 or later.

## 1.0.2.0 - 2026-11-12

- A Mac with an Apple M1 to M6 or A18 Pro chip gets per-core CPU temperatures and GPU temperatures from a table for its chip family, and CPU average and CPU hottest core computed from the cores that answer. Before, only the M5 Pro had per-core temperatures. The tables are adapted from the Stats project, except the M5 Pro and M5 Max core rows, which follow the measured M5 Pro. Only the M5 Pro has been measured.
- Battery cycles, Battery health and the Internal SSD temperature are new readings on a Mac that reports them. They come from public macOS battery and drive interfaces, asked at most every 1.5 seconds.
- On the M5 Pro the 18 readings named CPU super core 1 to 6 and CPU performance core 1 to 12 in 1.0.1.0 were all sensors on the super core cluster. A saved key keeps reading the same sensor under its new name, CPU super core 1 to 6 or CPU super cluster sensor 1 to 12. CPU performance core 1 to 12 are now the performance cores: pick one again under Reading to show a performance core. The new CPU average and CPU hottest core cover the 6 super cores and 12 performance cores.
- On Mac17,9 with the M5 Pro, 11 more temperatures can go on a key or dial: Airflow top, Charger proximity, Power supply proximity, Thunderbolt left and right, Trackpad, Trackpad actuator and GPU region 1 to 4.
- Every Mac gets each fan's target, minimum and maximum speed, Fan average with two or more fans, and Computer average and Hottest sensor. On Mac17,9 those two cover a fixed list of 37 temperatures, so a CPU super cluster sensor can read higher than Hottest sensor. On another Mac they cover the SMC temperatures between 10 and 120 °C in one read.
- Network receive and Network send keep their rate when an interface passes 4 GiB of traffic. Before, both showed Sensor missing for one read and their sparklines started over.
- **Source busy**, **Bridge failed** and **Needs macOS** say in the settings panel what happened and what to do next.
- The settings panel uses Mac wording: the alert direction box names fans and free space, the details filter samples are `*fan*` and `*cpu*core*`, fold and rotation hints name the Option key, and the Bar and Ring range help no longer mentions Yes/No readings.
- Support reports count the readings of the health source (`sourceRows.health`) and the computed readings (`computedRows`), name the CPU and the chip family table in use, and list which SMC keys answered, by name only.

<div id="1010---2026-10-27"></div>

## 1.0.1.0 - 2026-10-28

- Pressing a Sensor Reading key now cycles MIN, MAX and AVG values that Mac Sensors keeps from the reads since reading started, instead of N/A. They start over after a gap in that reading, and **Value shown** and detail tiles show the same values.
- Changing pages, opening sensor details or pressing Back keeps the reading session, so statistics, sparklines and rates carry on; reading stops 2 seconds after the last Sensor Reading key, Sensor Dial or detail tile leaves the deck.
- Keys and dials that show both system and SMC readings change once per read instead of twice in quick succession when both sources answer within 100 ms of each other.
- **Read every** has its own help: one shared read updates every reading key and dial, changing it clears sparkline history, and shorter intervals use more processor time.
- A blank **Read every** value means the 1 second default. A stored value above 5 seconds is read as 5 seconds, so readings no longer expire between reads.
- CPU usage and transfer rates appear about a quarter second after the first Sensor Reading key, Sensor Dial or detail tile appears, or after a page returns once reading has stopped, instead of one full read interval later.
- Keys and dials show Reading sensors, instead of keeping old values as live, when every reading lapses or fails before the first SMC read completes.
- A key whose saved reading is missing shows Sensor missing / pick again instead of Sensor missing / check again.
- Support reports from Intel-based Mac computers say the plugin runs natively instead of unknown.
- Status text in the settings panel no longer names the plugin as the source of sensor data, and the Text font line uses the same spacing as other fields.

## 1.0.0.0 - 2026-10-13

- Read selected Mac temperature, fan and power measurements, plus CPU activity, memory, storage and transfer counters, without changing hardware settings.
- Show one to four readings per key with sparklines, bars, rings, themes and thresholds.
- Browse reading sets on dials with local session statistics, individual reading colors and configurable controls.
- Open detail pages from a key and return with a configurable Back tile.
- Keep saved selections when a source is missing, and withhold failed or expired values.
- Package separate arm64 and x86_64 native readers for macOS 13.5+ and Stream Deck 7.1+.
- Record M5 Pro and Virtual Stream Deck qualification separately from pending physical Intel, device-gesture and sleep/wake checks.
