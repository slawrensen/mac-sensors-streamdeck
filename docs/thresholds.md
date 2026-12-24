---
layout: default
title: Thresholds and alerts
nav_order: 9
description: "Set Warn at, Critical at or both to change the display when the live value reaches a limit: amber for warning, red for critical."
---

Set **Warn at**, **Critical at** or both to change the display when the live value reaches a limit: amber for warning, red for critical.

Open **Alerts** in the key or dial settings. Thresholds use the current value, even while a key shows MIN, MAX or AVG.

Both fields are optional and independent. A key with neither set shows its themed value.

Each other reading on a multi-reading key can have limits of its own, a dial can give the reading on it separate limits, and an alert can wait, hold or be snoozed: see [Limits, timing and snooze](thresholds-alerts.html).

Alerts change only what the plugin shows: colors, and with **Auto cycle jumps to a critical reading** ticked, which reading a dial shows. They never write to the Mac. The SMC transport accepts read and key-information requests only, so an alert cannot change a fan speed or a power limit.

![Four key faces labeled CPU super 1 and CPU usage: Super core 1 at 62.4 °C on the normal theme with a sparkline, the same reading on an amber warning face with a bar, the same reading on a red critical face with a bar, and a CPU usage bar with amber and red zones](assets/img/alerts.png)

*Production-rendered sample data: Mac catalog readings with the custom label CPU super 1 on the first three faces, and illustrative values. Warn at 60 and Critical at 80 for the amber face, Warn at 40 and Critical at 60 for the red face, both with a bar, and Warn at 65 and Critical at 85 for the CPU usage bar. Rendered with **Accent colors** set to **Theme accent everywhere**, so the normal faces use the Void accent instead of the default type accents.*

## The two fields

| Field | Effect on a **key** | Effect on a **dial** |
| --- | --- | --- |
| **Warn at** | The whole face turns amber with near-black text | The single view's bar fill turns amber; in an overview view, the alerting row's value |
| **Critical at** | The whole face turns red with white text | The single view's bar fill turns red; in an overview view, the alerting row's value |
| **Alert when the value drops to or below these numbers (for fans and free space)** | Makes a low value the alarm | Same |

An empty field shows *Off*. On a dial the fields say what will change, such as *Off (bar turns amber)* in the single view and *Off (row value turns amber)* in an overview view.

Thresholds also mark the range on any face that draws one. A key whose **Graph under the value** is **Bar** or **Ring** (one-reading layout only) shows a muted amber zone from **Warn at** and a muted red zone from **Critical at**, running toward the alarmed end: the low end when the direction box is ticked. A dial's range bar marks them the same way. Zones are the alert colors blended toward the face background, and the live fill draws over them. A key's range is always automatic and widens to keep a zone visible. A dial with **Bar from** or **Bar to** set keeps those bounds, and a zone outside them is cut off. See [Graph under the value](sensor-reading.html#graph-under-the-value-sparkline-bar-ring).

## How the comparison works

### Thresholds are in the displayed unit

Type each number in the unit beside the field's name. **Warn at (°C)** takes degrees Celsius, **Warn at (GB)** takes gigabytes and **Warn at (Mbps)** takes megabits per second.

A temperature is compared after the °C to °F conversion. The panel saves that unit with the numbers when you type them, so a later **°F** switch converts them: a **Warn at** of `80` typed while the key shows °C fires at 176 °F once you tick **°F**. Leave °F off and the same reading compares in °C.

Numbers saved by Mac Sensors 1.0.2.0 or earlier carry no unit and compare in the unit the face shows. Tick **°F** on such a key and a **Warn at** of `80` fires at 80 °F, which is about 26.7 °C; every temperature in a live read on the measured M5 Pro was above that. Edit one of the numbers to save the unit, or enter Fahrenheit numbers: 176 for 80 °C. [Units the limits are typed in](thresholds-alerts.html#units-the-limits-are-typed-in) has the full rule.

For memory, disk, network and storage readings, the unit follows the size of the reading when the panel first shows it, and stays put while the panel is open. With **Data units** on Binary the fields say GiB or MiB/s instead. A fixed unit under [Unit and decimals per reading](sensor-reading.html#unit-and-decimals-per-reading) is the one the field shows. Switching any of these never changes an alert: the panel shows the same limit in the new unit. See [Data units](sensor-reading.html#data-units).

In Mac Sensors 1.0.2 these limits were typed in bytes. A limit you saved that way keeps its meaning and now shows in GB or Mbps. If you typed `50` there and meant 50 GB, 1.0.2 saved 50 bytes: the folded title says *Warn ≤ 50 B*, and typing `50` beside **(GB)** fixes it.

| Mac readings | Unit you type a limit in |
| --- | --- |
| Temperatures (CPU cores and zones, GPU, Battery, SSD, Wi-Fi, Airflow) | °C, or °F with **°F** ticked |
| Fans | RPM |
| Power (System total, DC in power, Battery power) | W |
| Voltage | V |
| Current | A |
| CPU usage, Busiest core, Core 1 usage and up, GPU usage, RAM usage, Battery charge, Battery health | % |
| RAM total, used, free, active, inactive, wired and compr.; Swap used; Disk total and Disk available | MB, GB or TB; MiB, GiB or TiB on Binary |
| Network in and Network out; Storage read and write | Mbps, Gbps or Tbps; MiB/s, GiB/s or TiB/s on Binary |
| RAM pressure | its number: 1 is Normal, 2 is Warning, 4 is Critical |
| Time to empty, Time to full | minutes |
| Battery cycles | cycles |

For **RAM pressure**, set **Warn at** to `2` and **Critical at** to `4`: the key turns amber when it reads **Warning** and red when it reads **Critical**.

### The trigger is at or past the limit

Reaching the number is enough:

- Normal direction (higher is worse): alerts when the value is at or above the threshold.
- Below direction (lower is worse): alerts when the value is at or below the threshold.

Critical is checked before warning, so a reading past both limits shows critical. A value that is not a finite number never alerts.

### Decimal commas are accepted

Both fields accept a period or a comma as the decimal point, so `70.5` and `70,5` both mean 70.5. Do not group digits with commas: `50,000` means 50, and a value with two commas is not a number. Blank means no threshold.

Anything that is not a number is kept as typed but ignored, and the field says so under it: *Not a number. Alerts ignore this field until it is one.* The folded Alerts title then names the field, such as *warn value is not a number*, or reads *Off: the values entered are not numbers* when neither field is a number.

The fields also accept exponent notation: `2e3` means 2000.

## Direction: alert when high or when low

By default higher is worse: the right setting for temperatures, power, CPU usage and transfer rates. Tick **Alert when the value drops to or below these numbers (for fans and free space)** for readings where low is the problem:

- **Fan speed**, on a fan that should keep spinning.
- **Disk available**, to know when free space drops under a floor.
- **Battery charge**, to know when it is time to plug in.

With the box ticked, **Warn at** and **Critical at** become floors: the alert fires when the reading falls to or below them.

## Alert colors

Key alert palettes are the same on every theme: amber `#E8940D` with near-black text `#1C1200` for warning, red `#CB2114` with white text for critical. The value text calculates to about 7.6:1 on the amber and about 5.6:1 on the red. Type accents, quad cell colors and a **Custom color** text setting do not override them.

A dial keeps its theme while alerting. Its single view fills the bar with `#E8940D` or `#CB2114`. Its overview views color the alerting row's value `#E8940D` for warning and `#FF3B30` for critical, adjusted toward 4.5:1 against the row background when needed.

Contrast is a calculation. Physical recognition across devices and color-vision differences has not been established; for device checks, see [Hardware compatibility](hardware.html). [Themes and colors](themes.html#alert-colors-take-priority) lists every alert token.

## Worked examples

The readings below come from a live read on the measured M5 Pro at 15.7 percent CPU usage. The limits are example values: choose limits for your Mac and how you use it. The plugin does not offer a hardware safety limit.

### CPU temperature: warn 80, critical 90

In that read, **Super core 1** was 49.6 °C.

- **Warn at** `80`
- **Critical at** `90`
- **Alert when the value drops**: unticked (higher is worse)

Below 80 °C the key stays themed. At 80 °C it turns amber; at 90 °C, red. The folded Alerts title reads *Warn ≥ 80 °C · critical ≥ 90 °C*. To read the face in Fahrenheit, tick **°F** in Display: limits typed in this version are converted, so `80` and `90` fire at 176 °F and 194 °F with no change, and the title keeps the unit they were typed in. On a key whose limits were saved by Mac Sensors 1.0.2.0 or earlier and never edited, enter `176` and `194` instead.

### Fan speed: alert when it drops

A floor for a fan you expect to spin:

- **Warn at** `500`
- **Critical at** `300`
- **Alert when the value drops**: **ticked**

Above 500 RPM the key is normal. At 500 or below it warns; at 300 or below it turns red, and a fan reading 0 RPM is red.

In the same read, **Fan 1** and **Fan 2** both read 0 RPM. A floor on those fans turns the key red whenever they read 0, so use a floor only on a fan that should always spin. To catch a fan speeding up instead, leave the box unticked and set **Warn at** to a speed you choose. Set **Decimals** to **0** on fan keys: Auto shows 0 RPM as 0.00.

### Free space on the startup volume

In the same read **Disk available** showed 293 GB, or 273 GiB with **Data units** on Binary. The fields say **(GB)**, so type the limits in GB:

- **Warn at (GB)** `50`
- **Critical at (GB)** `20`
- **Alert when the value drops**: **ticked**

When free space drops to 50 GB the key turns amber, and at 20 GB red. The folded title reads *Warn ≤ 50 GB · critical ≤ 20 GB*. With **Data units** on Binary the fields say **(GiB)**, and `50` there means 50 GiB.

### Network rate in bits

To turn the key amber at 100 Mbps, pick **Network in** and type `100` beside **Warn at (Mbps)**. In the same read, Network out showed 23.3 Mbps, so the same limit on it would have stayed quiet. With **Data units** on Binary the field says **(MiB/s)**; one MiB/s is about 8.4 Mbps.

> **Tip:** With the below direction, set **Critical at** lower than **Warn at**: critical is the deeper floor. Because critical is checked first, an inverted pair (Warn at 300, Critical at 500, box ticked) turns red at 500 and never shows amber. The same holds in the normal direction: a **Critical at** below **Warn at** turns red first.

## Where thresholds live

**Warn at**, **Critical at** and the direction box are in the **Alerts** section of both the Sensor Reading and Sensor Dial settings panels, below Display, with a folded **Timing** group (**Alert after**, **Clear by** and **Snooze lasts**) under them. The folded title states the rule in force and whether it is firing now (*warning now*, *critical now*). Each key and dial has one pair of its own, saved with the rest of that action's settings ([Sensor Reading settings](sensor-reading.html#settings), [Sensor Dial settings](sensor-dial.html#settings)).

On the **Two readings, stacked**, **Three readings, rows** and **Four readings, quad grid** key layouts, that pair is the **first** reading's limits, and each other reading gets a row of limits of its own under them. The Alerts help says *These are reading 1's unless a row below gives it its own; the key takes the highest level.* A key whose rows are empty alerts from its first reading alone and recolors the whole key when it crosses. See [Limits for each reading on a key](thresholds-alerts.html#limits-for-each-reading-on-a-key).

On a **dial**, thresholds and the manual bar range apply only to readings in the unit that was on the dial when you last changed any of them, because rotation can put readings with different units on one dial: a °C limit never fires on a fan you rotate to. The folded title adds the unit, such as *°C readings only*. A dial can also jump to a critical reading with **Auto cycle jumps to a critical reading in the rotation and holds there while it stays critical**. Details: [Alerts on a dial](sensor-dial.html#alerts-on-a-dial) and [Thresholds and mixed units](dial-controls.html#thresholds-and-mixed-units).

In a [detail view](sensor-details.html), reading tiles draw without alert colors. A Back tile with its own reading follows its own Alerts settings; an unconfigured Back tile shows the opener's reading with the opener's thresholds.

## Where to go next

- [Limits, timing and snooze](thresholds-alerts.html): limits for each reading, **Alert after**, **Clear by**, snooze, and how units and formats meet the limits.
- [Sensor Reading](sensor-reading.html#warn-at-and-critical-at): where the fields sit on a key, with Bar and Ring zones.
- [Alerts on a dial](sensor-dial.html#alerts-on-a-dial): bar fill, overview rows and unit scoping.
- [Themes and colors](themes.html#alert-colors-take-priority): the alert palettes against every theme.
- [Troubleshooting](troubleshooting.html#thresholds-do-not-fire): when an alert does not fire.
