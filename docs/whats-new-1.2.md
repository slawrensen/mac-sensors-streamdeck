---
layout: default
title: What changed in 1.2
nav_order: 14.3
description: "What 1.2.0.0 changes on keys and dials: strip displays, backgrounds, GPU, memory, battery and per-core readings, corrected core temperatures by chip, and which saved keys need a new pick."
---

Sensor Dials can join into one graph across the touch strip, keys and dials can have a background, and the **Reading** list has more to pick from. Core temperatures on several Apple chips were wrong in 1.0.2 and are corrected. After the update most keys need nothing. If one shows **Sensor missing**, find your chip under [Saved keys by chip](#saved-keys-by-chip) and pick a reading again.

1.2.0.0 follows 1.0.2.0; 1.1.0 was not published. The [changelog](changelog.html) lists every change.

## New on the deck

| Change | What you see |
| --- | --- |
| Strip display | On a Stream Deck + or + XL, the dials join into one graph across the touch strip, or two side by side. Pick one of nine graphs over the last 1, 5 or 15 minutes, or press **Build screens** and it proposes screens from this Mac's sensors, such as a small history graph for each CPU core's usage. See [Strip display](strip-display.html). |
| Background | **Glass**, **Tint**, **Outline** and **Clear** let a picture set in the Stream Deck app show behind the readings. **Stars**, **Dusk** and **Nebula** draw one picture across the whole deck. Pick one under **Background**, or once for every key and dial under **Advanced**, **Shared defaults**. See [Background](sensor-reading.html#background). |
| Time window | A key's sparkline or a two-row dial spans the last 1, 5 or 15 minutes. See [Time window](sensor-reading.html#time-window). |
| Limits for each reading | Each reading on a key or dial can turn amber or red on its own limits. **Alert after** makes an alert wait, **Clear by** holds it until the reading is clearly back, and a press can snooze it. See [Limits, timing and snooze](thresholds-alerts.html). |
| Limits in the unit you see | Memory, disk and rate limits are typed in the unit beside the field name. To warn when **Disk available** drops to 50 GB, type 50 beside **(GB)**; 1.0.2 needed 50000000000. Limits you saved keep their meaning. If the folded **Alerts** line says something like **50 B**, that limit was saved as 50 bytes: type 50 again. |
| Calculated readings | Under **Advanced**, **Calculated readings**, make the sum, average, lowest or highest of 2 to 8 readings, or the difference or ratio of two. See [Calculated readings](data-sources.html#calculated-readings). |
| Reading search | Type a kind of reading in the **Reading** box: `cpu temp`, `watt`, `download` and `battery time` each list what fits. |
| Names that fit | Every reading name fits whole on a key at its smallest label size, so some are shorter: **CPU performance core 1** is now **Perf core 1**, **Network receive** is **Network in** and **Startup volume available** is **Disk available**. A label you typed stays. On a three-reading key a name with no room becomes a shorter whole name, such as Perf 12. The small labels on a four-reading key now keep the number, so FAN becomes FAN1. |
| No value now | When this Mac has a reading but nothing usable to show, the key or dial keeps its name and says **No value now**, or **No estimate** for a battery time. A dial moves past it. 1.0.2 showed **Sensor missing**. See [A reading with no value right now](status-screens.html#a-reading-with-no-value-right-now). |

![Six strip graphs, one under the other: Trend, Lanes, Group as Rows, Group as Tiles, Meters as Liquid and Ambient, each across the touch strip of a Stream Deck +](assets/img/strip-display.png)

*Production-rendered sample data, not a capture from a device.*

## New readings

All of these are under **Reading** in a key's or dial's settings, on a Mac that reports them.

| Reading | What it shows |
| --- | --- |
| **GPU usage** | How busy the graphics processor is, in percent. It joins the list after its first value above 0, and only on a Mac where one graphics processor reports it. After that, 0 is an idle graphics processor. Each value covers the time since any app last asked, so another monitoring app can make it read low or 0. |
| **RAM used**, **RAM usage** | App memory, wired and compressed memory together, in GB and as a percent of installed memory. Activity Monitor's Memory Used can read higher. [Data sources](data-sources.html#system-counters) has the numbers from my Mac. |
| **RAM pressure** | **Normal**, **Warning** or **Critical**, as macOS judges it. For alerts its number is 1, 2 or 4, so set **Warn at** to 2 and **Critical at** to 4. A bar or ring runs 0 to 4. |
| **Battery charge** | Percent, on a Mac with a battery. For a low battery alert, type the percent in **Warn at** and tick **Alert when the value drops to or below these numbers (for fans and free space)**. The tick box works for a battery too. |
| **Time to empty**, **Time to full** | Minutes. The first shows on battery power, the second while charging. The key keeps its name and shows **No estimate** in the other state, and while macOS is still working out its estimate. |
| **Busiest core**, **Core 1 usage** and up | The usage of the busiest logical CPU, and of each one. The numbers follow macOS's own order and do not match the Super, Perf or Eff core temperatures. A Mac with more than 64 logical CPUs gets **Busiest core** alone. |
| **Battery hottest**, **Battery gauge** | Battery temperatures, only on the MacBook Pro with the model identifier Mac17,9 and an M5 Pro. **Battery hottest** needs the 18-core M5 Pro, the one I measured. |
| **DC in rail** | Input power in watts, on an Apple silicon Mac that has this sensor. On a Mac Studio with M5 Ultra, two owners reported that **System total** and **DC in power** read 0 W. A key on either now shows **No value now** there, and this is the reading to use. |

On my 18-core M5 Pro the list grew from 89 readings to 116, seen while its battery was charging. Clock speeds, and CPU and GPU power on Apple silicon, are still not offered. [Data sources](data-sources.html) says where each reading comes from.

## Corrected core temperatures

1.0.2 took its sensor tables for M1 to M6 from the Stats project, and I had measured only the M5 Pro. Several of those tables were wrong. The new ones are checked against public sensor dumps and load tests from other people's Macs. I have still measured one Mac, a MacBook Pro Mac17,9 with an M5 Pro. If a name or value looks wrong on yours, [send me a reading report](hardware.html#send-a-reading-report-from-your-mac).

| Chip | What 1.0.2 got wrong | What you see now |
| --- | --- | --- |
| M1 | It asked for the M1 Pro's sensors, which a base M1 does not have. No core temperature, CPU average or CPU hottest core could show. | **CPU sensor 1** to **7** and **Eff zone 1**, with **CPU average** and **Hottest core**. There is no GPU or RAM temperature. The evidence is from a 13-inch MacBook Pro; a MacBook Air, Mac mini or iMac with M1 may differ. |
| M3 | It asked for twelve performance cores and eight GPU sensors that this chip does not have. | **CPU sensor 1** to **8**, and **GPU 1** to **6** from the chip's own GPU sensors. |
| M3 Pro | Its twelve performance cores do not exist on this chip. Four of its GPU readings did not follow the GPU's load, three read low and the eighth never showed. | **CPU sensor 1** to **12**, and **GPU 1** to **8** from the chip's own GPU sensors. The GPU readings can have no value while the GPU is idle; [Data sources](data-sources.html#where-the-chip-rows-come-from) says what is known. |
| M3 Max, M3 Ultra | Its twelve performance cores were other sensors on the chip, which warm less than the cores. | **CPU sensor 1** to **12** for the cores. **CPU average** and **Hottest core** read higher under load. I have not checked an M3 Ultra. |
| M4 Pro, M4 Max | A parked core showed its placeholder, 40.0 °C, as a temperature. CPU performance core 6 read about 10 °C above the others, so CPU hottest core jumped. | **Perf core 1** to **10** and **CPU sensor 1** to **10**. A parked core shows **No value now**, so for a key that should always read, pick **CPU average** or **Hottest core**. At idle those two can cover the efficiency cores alone. |
| M5 Pro with 15 cores | It was treated as the 18-core chip I measured. | **CPU average** and **Hottest core** cover the core and **Super zone** sensors that answer. It has no **Battery hottest**. |

The M1 Pro, M1 Max, M1 Ultra, base M4, A18 Pro, 18-core M5 Pro, M5 Max and M5 Ultra keep the same core sensors. M2, base M4, base M5 and M6 have new names for some of theirs.

## Saved keys by chip

A saved key or dial keeps its sensor wherever 1.2 still lists that sensor, and takes its new name. A label you typed stays. The table lists the keys that showed a value in 1.0.2, as far as the public dumps tell, and now show **Sensor missing**, another number or another kind of sensor. [Data sources](data-sources.html#keys-saved-with-102-on-another-chip) also lists the ones that never answered.

| Chip | Saved in 1.0.2 | In 1.2 |
| --- | --- | --- |
| M3, M3 Pro, M3 Max, M3 Ultra | CPU efficiency core 3 | Now **Eff zone 1**. |
| M3 Pro, M3 Max, M3 Ultra | CPU efficiency core 4 | Now **Eff core 3** on an M3 Pro and **Eff zone 2** on an M3 Max or M3 Ultra. |
| M3 Pro | GPU 1 to 4 | **Sensor missing**. Pick **GPU 1** to **8** again. |
| M3 Pro | GPU 5, 6 and 7 | Now **SoC sensor 1**, **2** and **3**, under System. For the GPU, pick **GPU 1** to **8**. |
| M3 Max, M3 Ultra | CPU performance core 1 to 12 | Now **SoC sensor 1** to **12**, under System. For a core, pick **CPU sensor 1** to **12**. |
| M4 Pro, M4 Max | CPU performance core 6 and 8 | **Sensor missing**. Pick **Hottest core** or a **Perf core** again. |
| M4 Pro, M4 Max | CPU performance core 7 | Now **Perf core 10**. |
| M2 Pro, M2 Max, M2 Ultra | CPU efficiency core 1 to 4 | Now **Perf zone 1** to **4**: these sensors sit with the performance cores. For the efficiency cores, pick **Eff zone 1**. |
| M2 | CPU performance core 1 to 8 | Now **CPU sensor 1** to **8**. This chip has four performance cores, so the old names could not each be one core. |
| M4 | CPU performance core 1 to 8 | Now **Perf zone 1** to **8**. This chip has four performance cores too; all eight sensors warm with them. |
| M5 | CPU sensor 4 and up | The same sensor under a lower number: 4 is now 3, 5 is 4, 7 is 5, and so on up to 18, which is 11. The list holds only the 11 sensors this chip has. |
| M6 | CPU super, performance and efficiency cores | The same sensors under new names and numbers. CPU efficiency core 4 to 6 are now **SoC sensor 1** to **3** and no longer count in **CPU average**. |

To pick again, open the key's or dial's settings. Under **Saved reading not found**, choose **Pick another reading**. If the key still shows a value, go straight to the **Reading** box. Type in it and choose from the list. [SMC readings](data-sources.html#smc-readings) has the full list for every chip and says what a core, a zone and a sensor number mean.

## Other values that change

- **Memory in GB.** Memory and swap count the way macOS shows them, so **RAM total** on a 64 GB Mac reads 64.0 GB. 1.0.2 showed 68.7 GB. Disks keep steps of 1000. An alert limit on memory still triggers at the same amount.
- **Memory details on older macOS.** **RAM free**, **RAM active**, **RAM inactive**, **RAM wired** and **RAM compr.** now appear on macOS 13.5 to 15 and 26.0 to 26.4, where 1.0.2 left them out. I have not run them on those versions.
- **Storage rates.** **Storage read** and **Storage write** no longer count a mounted disk image on top of the drive that holds it.
- **Battery cycles** is a whole number unless you set decimals.
- **CPU usage and rates at the start and after a sleep.** Keys show **Reading sensors** for the first quarter second, and for one read after the Mac wakes. 1.0.2 showed **Sensor missing**.
- **After sleep.** When the Mac wakes from more than 15 seconds of sleep, keys and dials show **Reading sensors** until a new read returns. 1.0.2 showed **No sensor data**.

## If you go back to 1.0.2

Keys and dials draw their theme's background, joined dials show their own readings, and the readings new in 1.2 show **Sensor missing**. 1.0.2 ignores the settings that 1.2 added.

## What I have checked

Software tests, scripted sensor data for each Apple chip family and a simulated Stream Deck cover how 1.2 behaves. I read the sensors on one Mac, the M5 Pro, on macOS 27.2.1. In the Stream Deck 8.0.0 app, a development copy of 1.2.0 drew 32 keys on the Virtual Stream Deck with live values, and I checked the memory, disk and battery ones against macOS's own tools. On a development build made before 1.2.0, keys on **Glass**, **Tint**, **Outline** and **Clear** showed a page picture in the Stream Deck 7.6.1 app's window, with a Stream Deck MK.2 attached. Not checked yet: those looks on the deck's own keys, the settings panel inside the Stream Deck 8.0.0 app, dial gestures on a physical Stream Deck + or + XL, a real sleep and wake with a deck attached, and an Intel Mac. [Hardware compatibility](hardware.html) keeps the list.

[What changed in 1.0.2](whats-new-1.0.2.html) covers the release before this one.
