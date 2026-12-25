---
layout: default
title: Changelog
nav_order: 15
description: "Changes in each Mac Sensors release, newest first."
---

## 1.2.0.0 - 2026-12-23

Sensor Dials can join into one graph across the touch strip, keys and dials get backgrounds, and there are new readings for GPU usage, memory, battery and each CPU core. The core temperatures on several Apple chips were wrong in 1.0.2 and are corrected here. This release also holds the work planned as 1.1.0, which was not published. [What changed in 1.2](https://docs.slawrensen.com/mac-streamdeck/whats-new-1.2.html) has the details and a table of saved keys by chip.

New on keys, dials and the touch strip:

- **Strip display** on a Stream Deck + or + XL: one graph across the dials, or two with **Equal split**. A graph is **Trend**, **Area**, **Compare**, **Lanes**, **Heat**, **Group**, **Ambient**, **Meters** or **Events**, over the last 1, 5 or 15 minutes. **Build screens** proposes graphs from this Mac's sensors, and **Make the strip** creates them. A whole strip keeps up to eight screens and shows one at a time. See [Strip display](https://docs.slawrensen.com/mac-streamdeck/strip-display.html).
- **Background** on keys and dials. **Glass**, **Tint**, **Outline** and **Clear** let a picture set in the Stream Deck app show behind the readings. **Stars**, **Dusk** and **Nebula** draw one picture across the whole deck. **Words in the accent color** colors the names on Glass, Tint and Outline. **Advanced → Shared defaults** sets one **Background** for everything that has none of its own.
- **Time window** on a key's sparkline or a two-row dial: 1, 5 or 15 minutes. History is capped at 2 MiB plus a separate 768 KiB for Group and Ambient strip graphs.
- Each reading on a key or dial can have its own limits, with **Alert after**, **Clear by** and **Snooze lasts**. Limits keep the unit they were typed in, so a later switch to **°F** converts them.
- **Advanced → Calculated readings**: the sum, average, lowest or highest of 2 to 8 readings, or the difference or ratio of two.
- **Unit and decimals per reading**: a reading keeps its own unit and decimals wherever it shows.
- A **Sensor Control** key can **Snooze alerts**, **End alert snooze** and drive a strip: its screens, its time window, the highlighted reading and **Inspect (pause the view)**.
- **Page layout** keeps chosen cells of a detail page empty, and detail filters take `|`: `cpu | fan` lists every reading either pattern matches.

New readings:

- **GPU usage**, on a Mac with one graphics processor that reports it. It joins the list after its first value above 0. Another app that polls GPU usage can make it read low or 0.
- **RAM used**, **RAM usage** in percent, and **RAM pressure**, which shows **Normal**, **Warning** or **Critical**. For alerts its number is 1, 2 or 4: set **Warn at** to 2 and **Critical at** to 4.
- **Battery charge**, **Time to empty** on battery power and **Time to full** while charging. While macOS has no estimate, the key keeps the reading's name and shows **No estimate**.
- **Busiest core**, and **Core 1 usage** and up, one for each logical CPU on a Mac with up to 64.
- **Battery gauge** on Mac17,9 with the M5 Pro, **Battery hottest** on the 18-core one, and **DC in rail** on Apple silicon Mac computers that have that sensor.

Corrected readings:

- The chip tables in 1.0.2 named sensors that some chips do not have, and gave some the wrong name. The new tables follow the Stats project and public sensor dumps and load tests. I have measured one Mac, a MacBook Pro Mac17,9 with an M5 Pro, and none of the other chips.
- Base M1: no core temperature, **CPU average** or **Hottest core** could show, because 1.0.2 asked for the M1 Pro's sensors. It now has **CPU sensor 1** to **7** and **Eff zone 1**. It has no GPU or RAM temperature.
- M3 and M3 Pro: the twelve performance cores in 1.0.2 do not exist on these chips. They now have **CPU sensor** rows (8 on M3, 12 on M3 Pro) and GPU temperatures from the chip's own GPU sensors.
- M3 Max: the twelve performance cores in 1.0.2 were other sensors on the chip that warm less than the cores. They are now **SoC sensor 1** to **12**, and the cores are **CPU sensor 1** to **12**. **CPU average** and **Hottest core** read higher under load. M3 Ultra uses the same table, which I have not checked on one.
- M4 Pro and M4 Max: a parked core's placeholder, 40.0 °C, showed as its temperature and counted in **CPU average**, and CPU performance core 6 read about 10 °C above the others. They now have **Perf core 1** to **10** and **CPU sensor 1** to **10**, and a parked core shows **No value now**. Use **CPU average** or **Hottest core** for a key that should always read.
- M2, base M5 and M6: some sensors have new names that say which cores they sit on, and M2 and base M5 gain **Eff zone** readings.
- Base M2 and base M4: CPU performance core 1 to 8 are now **CPU sensor 1** to **8** on M2 and **Perf zone 1** to **8** on M4. These chips have four performance cores, so eight names for single cores could not be right.
- **Virtual diode** has no value instead of about -40 °C on some Intel iMac computers (from public dumps, not tried on one).
- A 15-core M5 Pro is no longer treated as the 18-core one I measured. Its **CPU average** and **Hottest core** cover the core and **Super zone** sensors that answer.
- Memory and swap count the way macOS shows them: **RAM total** on a 64 GB Mac reads 64.0 GB, not 68.7 GB. Disks keep steps of 1000.
- **RAM free**, **active**, **inactive**, **wired** and **compr.** appear on macOS 13.5 to 15 and 26.0 to 26.4, where 1.0.2 left them out. I have not run it on those versions.
- **Storage read** and **Storage write** no longer count a mounted disk image on top of the drive that holds it.
- **System total** and **DC in power** no longer show 0 W on a Mac whose SMC reports them as 0; a key on either shows **No value now**. On Intel Mac computers, more power sensors can be read (from public dumps, not tried on one).

Fixes and easier settings:

- When this Mac has a reading but nothing usable to show, the key or dial keeps the reading's name and shows **No value now**, and a turn or the auto cycle moves a dial past it. Before, it showed **Sensor missing** and held the dial. **Sensor missing** now means that this Mac does not report the reading or that its last read failed.
- CPU usage and the network and storage rates show **Reading sensors** for the first quarter second after reading starts and for one read after the Mac wakes, instead of **Sensor missing**.
- Every reading name fits whole on a key at its smallest label size, such as **Perf core 12**, **Network in** and **Disk available**. **Wi-Fi** and **SSD** replace Airport and NAND. Readings are listed by group and in number order.
- A long name on a three-reading key becomes a shorter whole name where one fits, such as Perf 12. The small labels on a four-reading key keep a reading's number, so an existing key can read FAN1 where it read FAN.
- Limits for memory, disks and rates are typed in the unit beside the field name. For **Disk available**, type 50 beside **(GB)** instead of 50000000000. Limits you saved keep their meaning.
- The **Reading** search knows kinds of readings: `cpu temp`, `watt`, `download` and `battery time` all find something.
- After a sleep longer than 15 seconds, keys and dials show **Reading sensors** until a new read returns, instead of **No sensor data**.
- Ring numbers of three or more digits stay clear of the ring, names on three-reading keys stay clear of their numbers, and a warning row on an **Ember** dial stands out.
- **SSD SMART** stays on the key when another app is reading the drive at the same moment. Before, the key showed **Sensor missing** for a read and started **MIN**, **MAX** and **AVG** again.
- A sparkline never records a value the sensor did not send again, so a held reading draws a gap instead of a flat line.
- **Battery cycles** is a whole number unless you set decimals.
- On a dial, typing a limit for a reading in another unit clears the old limits you leave alone. Before, a Critical at of 95 °C became 95 bytes once you typed a Warn at for RAM. Emptying one limit leaves the other as it was.
- The key marked delete removes a reading from a dial's list. Before, only fn+delete did.
- A reading saved on another Mac model says so in the settings panel, with **Pick another reading**.
- **Bridge failed** and **Source busy** name the same first step on the key and in the settings panel.
- The WebSocket library is updated past advisory GHSA-37g9-w4hg-h9qr. The plugin's only connection is the local one to the Stream Deck app.

Compatibility:

- This release only adds settings, and a saved key or dial keeps its sensor under the new name wherever 1.2 still lists that sensor. **Use it everywhere** (**Advanced → Shared defaults**) is the one button that removes fields: each key's, dial's and strip's own **Background** and **Words in the accent color**.
- Some saved keys show **Sensor missing** because their sensor was wrong for the chip. On M3 Pro: GPU 1 to 4. On M4 Pro and M4 Max: CPU performance core 6 and 8. Open the key's settings and pick a reading again under **Reading**.
- Some saved keys keep their sensor under a very different name. On M3 Max, CPU performance core 1 to 12 are now **SoC sensor 1** to **12**: pick a **CPU sensor** to show a core. On M3 Pro, GPU 5 to 7 are now **SoC sensor 1** to **3**. On M4 Pro and M4 Max, CPU performance core 7 is now **Perf core 10**.
- Going back to 1.0.2 ignores the new fields: every key and dial draws the theme's background, keys draw recent samples and alert only from the first reading's **Warn at** and **Critical at**, joined dials show their own readings, and calculated readings and the readings new in 1.2 show **Sensor missing**.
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
