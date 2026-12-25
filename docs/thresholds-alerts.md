---
layout: default
title: Limits, timing and snooze
nav_order: 9.5
description: "Give each reading on a key its own limits, make an alert wait or hold, snooze it with a press or a dial gesture, and see how units and formats meet the limits."
---

Each reading on a multi-reading key can turn the key amber or red on its own limits. An alert can wait before it shows, hold until the reading is clearly back, and be snoozed with a press or a dial gesture. [Thresholds and alerts](thresholds.html) covers **Warn at**, **Critical at**, the direction box and the alert colors; this page covers what sits beside them.

An alert shows on the deck, and only while its key, dial or detail tile is there: it sends no macOS notification, and nothing is watched while no Mac Sensors reading is on any deck. These settings never write to the Mac. Their behavior comes from the code and its software tests; I have not judged an alert, a wait or a snooze on a physical deck with Mac Sensors.

## Limits for each reading on a key

On the **Two readings, stacked**, **Three readings, rows** and **Four readings, quad grid** key layouts, **Warn at** and **Critical at** are the first reading's limits. Under them, every other reading on the key gets a row of its own with **Warn at**, **Critical at**, **Clear by** and a direction box, so each reading alerts on its own numbers in its own unit. The whole key recolors at the highest level any reading reaches; while it does, the readings that are not alerting draw their values in a muted tone. A row left empty never alerts. The folded Alerts title adds how many readings have limits of their own (for example *own limits on 2 readings*).

Each reading has one set of limits:

- A reading shown on two rows (say a live value above its pinned maximum) has one set. The second row has no fields and names the row or fields that cover it.
- If limits saved in a row belong to the first reading, for example after you swap two readings, that row shows under the fields and is the one in force. A note under **Warn at** says the fields are not in use, and the title line drops *first reading*.
- A row's direction box and **Clear by** wait until the row has a **Warn at** or **Critical at**.
- A row can be edited only while its reading has a value, because its unit is saved with the numbers. While the reading is missing or has no value right now, the row is disabled and says *Limits can be edited once this reading reports.* A reading saved on another Mac model says that instead; pick this Mac's own reading for that slot, then set its limits.

A row's numbers keep the unit they were typed in, as the first reading's do. If a reading later reports a different unit (other than a °C and °F switch, which converts), its row says the limits were set for the old unit, and they stay off until you edit them.

A key that has no row of its own set alerts from its first reading alone, as Mac Sensors 1.0.2.0 did.

## Timing on a key

The key's **Alerts** section has a folded **Timing** group. A key that never sets it alerts as before.

- **Alert after** waits that long before a level shows: **Immediately**, **2 seconds**, **5 seconds**, **10 seconds** or **30 seconds**. The reading has to stay past the limit for that long; dropping back inside it, or a gap in the data, starts the wait again.
- **Clear by** keeps a level up until the first reading is that far back on the safe side of the limit it crossed, so a reading sitting on the line does not flicker. Each reading's row has its own **Clear by**.
- **Snooze lasts** (**Off (a press keeps its action)**, **5 minutes**, **15 minutes** or **1 hour**): while the key shows an alert, a press silences it for that long instead of doing its usual action, and a thin band along the top of the key marks the snooze. A higher level, a recovery or the end of the time ends it. When **A press** includes a hold, a hold still does that action, as the panel says: *A hold still does what Press sets for it.* A detail view's Back tile never snoozes.

## Dial: separate limits, timing and snooze

These controls are in the dial's **Alerts** section, under the dial's own limits. Leave them alone and the dial alerts as described on [Thresholds and alerts](thresholds.html).

**Separate limits for** *the reading on the dial* gives that one reading its own **Its warn at**, **Its critical at** and direction (**Its alert is for a drop to or below these numbers**), which replace **Warn at** and **Critical at** for it alone and stay with it through rotation. The fields show once you tick the box, and while another reading of the rotation set has separate limits. Without a rotation set, that is another reading of the same sensor group. Ticking the box saves the limits in the reading's own unit, shown in brackets after each label (°F when the dial's **°F** box is on). **Disk available** says (GB) there and **Network in** says (Mbps), so `50` beside (GB) means 50 GB. When the dial's own limits cover the reading, they are copied in as a starting point, so ticking alone changes nothing: a warning that shows, a wait under way and a snooze all carry on, and clearing the box again does the same. The box waits while the reading is not reporting, because there is no unit to save yet. Clearing the box removes that reading's limits and nothing else. If the reading later reports a different unit, its limits stand down instead of being reinterpreted, and a note under the section says so until you edit them (a switch between °C and °F is converted, not reinterpreted).

**Timing** is folded under the limits:

| Setting | What it does | Default |
| --- | --- | --- |
| **Alert after** | A level shows only after the value has stayed past its limit for 2, 5, 10 or 30 seconds over consecutive readings. Missing data restarts the wait, and so does a stretch with no readings at all, such as time the dial spent on another page while no other Sensor Reading key, Sensor Dial or detail tile was on screen. | **Immediately** |
| **Clear by** | A level stays until the value is back past its limit by this amount, in the unit of the dial's limits. **Its clear by** does the same for a reading's separate limits. | 0: clears at the limit |
| **Snooze lasts** | How long **Snooze alerts** silences a dial: **5 minutes**, **15 minutes** or **1 hour**. | 15 minutes |

**Snooze alerts** is a command, not a setting, as the help under **Timing** says: *Snooze with a Custom gesture or a Sensor Control key.* Assign it to **Short push**, **Long push**, **Touch tap** or **Long touch** on the **Custom** preset ([Dial controls and presets](dial-controls.html#custom)), or to a [Sensor Control key](dial-controls.html#the-sensor-control-key-action). It silences every alert the dial shows at that moment, each at its current level, and the bar or row goes back to its normal color while a thin band along the top of the dial marks the snooze. A snooze ends early when the value recovers, and a reading that goes from warning to critical alerts again. When the time is up, the next current reading ends the snooze; while the dial shows a status screen, nothing alerts and the snooze waits. **End alert snooze** on a Sensor Control key ends it at once. A snoozed critical reading neither holds nor pulls the auto cycle.

Nothing here is written to settings while it runs: the wait, the recovery state and any snooze live in the plugin's memory. They survive a page or profile switch for up to 30 minutes, like pause and pin, and start fresh when the plugin restarts.

On Ember, the dial's bar color sits close to the warning amber, so while a warning shows on an Ember dial whose bar is in Ember's own accent, the bar's empty track turns a muted amber too. In the two- and three-row views Ember's numbers are close to that amber as well, so a warning row puts its number in dark digits on an amber field. The other themes color the bar or the number alone.

## Units the limits are typed in

Every limit field names its unit beside its label, such as **Warn at (°C)**, **Warn at (GB)** or **Warn at (Mbps)**. Type the number in that unit.

For a temperature on a key or a dial, the panel saves the unit with the numbers when you type them, so a later **°F** switch converts them instead of changing what they mean: a **Warn at** of `80` typed while the face shows °C fires at 176 °F once you tick **°F**, and a dial's range bar marks its zones there too. The Alerts title line then prints the numbers in the unit they were typed in, and on a key a note under the fields says the key converts them. Numbers saved by Mac Sensors 1.0.2.0 or earlier have no saved unit and are compared in the unit the face shows until you edit one of them; that edit saves the unit they are compared in at that moment, so the numbers you did not touch keep their meaning. The saved unit covers only the exact numbers it was saved with: if you go back to 1.0.2.0 and change **Warn at** or **Critical at** there, this version compares the numbers in the unit the face shows, as 1.0.2.0 does, until you edit one of them here again.

For a memory, disk, network or storage reading, the unit follows the size of the reading when the panel first shows it: MB, GB or TB, and Mbps, Gbps or Tbps. It stays put while the panel is open. With **Data units** on Binary the fields say MiB to TiB, or MiB/s to TiB/s. Switching Decimal and Binary shows the same limit in the other unit and never re-arms an alert ([Thresholds and alerts](thresholds.html#thresholds-are-in-the-displayed-unit)).

Limits typed in bytes in Mac Sensors 1.0.2 keep their meaning and show converted. One too small for the unit shows as it was saved, such as *Warn ≤ 50 B*: type it again in the unit beside the field.

A fixed unit under [Unit and decimals per reading](sensor-reading.html#unit-and-decimals-per-reading) is the one the fields use too: fix **Disk available** to **GiB** and its fields say (GiB). The comparison stays with the byte count macOS reports. On a disk, KB to TB rescale that byte count by 1000 per step, and KiB to TiB by 1024 per step. RAM and swap count in steps of 1024 either way, so `48` beside (GB) fires when the key reads 48.0 GB. Changing a reading's unit or decimals never re-arms or silences an alert.

## Strips

A [strip display](strip-display.html) has its own **Alert bands** under **Scale and alerts**: a warn and a critical range behind one reading, up to four per graph, and one pair for every reading of a Group. The dials' own limits, timing and snooze wait while the dials are in the strip. A band's limits are typed in the unit its reading's name carries in the band's menu, for example **Disk available (GB)**, and the strip's band labels show the limit in the reading's unit. Changing that unit never moves the limit.

## Older versions

Mac Sensors 1.0.2.0 and earlier ignore these settings. After a downgrade a key alerts from its first reading's **Warn at** and **Critical at** alone, and a dial from **Warn at** and **Critical at** alone, immediately, with no snooze. A push or touch gesture set to **Snooze alerts** does what the Legacy preset does with it instead: a push resets session stats (as far as **A stats reset clears** reaches), a tap cycles the stat mode and a touch hold goes back to the current value. A Sensor Control key set to **Snooze alerts** or **End alert snooze** shows the Stream Deck alert triangle there, as for any command that version does not know. The settings stay saved and apply again after an update.

## Where to go next

- [Thresholds and alerts](thresholds.html): **Warn at**, **Critical at**, the direction box, alert colors and worked examples.
- [Sensor Reading](sensor-reading.html#warn-at-and-critical-at) and [Alerts on a dial](sensor-dial.html#alerts-on-a-dial): where the fields sit.
- [The Sensor Control key action](dial-controls.html#the-sensor-control-key-action): **Snooze alerts** and **End alert snooze**.
