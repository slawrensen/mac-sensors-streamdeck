---
layout: default
title: Strip display
nav_order: 6.5
description: "Join the Sensor Dials of a Stream Deck + or + XL into one graph across the touch strip, or two graphs side by side."
---

A **strip display** joins the Sensor Dials of a Stream Deck + or + XL into one graph across the touch strip. Each dial keeps its own reading and settings for when it leaves the strip.

The strip display is checked in renderer tests and software tests only. It has not run on a physical Stream Deck + or + XL with Mac Sensors, and the Virtual Stream Deck has no dials or touch strip, so it cannot show one. [Hardware compatibility](hardware.html#strip-display-and-deck-backgrounds) says what is still unmeasured.

![Six strips of a Stream Deck +, one under the other. Trend draws two temperatures as lines with the current 62.4 °C at the right. Lanes stacks CPU usage, System total and Fan 1. Group as Rows shows the usage of 18 cores as colored time bars beside a large 64.0 %. Group as Tiles gives eight temperatures a small graph each. Meters as Liquid fills four frames to 37.5, 24.0, 61.8 and 80.0 %. Ambient draws every temperature as a colored line.](assets/img/strip-display.png)

*Production-rendered sample data, not a capture from a device: the graphs the plugin draws for a Stream Deck +, on the Void theme over five minutes. **Accent colors** set to **Theme accent everywhere**.*

## Make a strip

1. In the Stream Deck app, drag a **Sensor Dial** from the **Mac Sensors** category onto each dial of the deck.
2. Open any of them. **Strip** lists the screens this Mac's sensors can fill, each ticked. Untick what you do not want.
3. Press **Make the strip**.

Every change under **Strip** then saves at once. **Whole strip** shows the same list with a preview of what it makes.

While a slot still needs a Sensor Dial or a dial is in another strip, **Strip** shows no list. Choose **Whole strip** to see it: **Make the strip** waits, the reason sits above the list, and the [row of circles](#missing-dials-and-leaving) marks the dial.

The list's first words, **Screens for this Mac**, are a dropdown. **One reading only** there swaps the list for a strip of this dial's reading, and **Screens for this Mac** brings the list back.

**Equal split** shows two graphs side by side and starts from a [pair](#equal-split-pairs) this Mac's sensors fill. The first pair that fits is picked, so **Make the strip** makes it. The dropdown under the preview picks another pair, or **Choose each half** to fill the halves yourself.

**Independent dials** is the default: each dial shows its own reading. A **Whole strip** is 800 by 100 on a Stream Deck + and 1200 by 100 on a + XL; each half of an **Equal split** is half that.

### Build screens

**Build screens** proposes screens from this Mac's sensors, found by sensor type and by words in the group and reading names. It skips any it cannot fill, any already on the strip, and any past the [Group history share](#group). It can propose these six:

- **CPU**: Lanes of the CPU's temperature, usage and power (Trend with one of them). On the measured Mac17,9 that is **CPU average** and **CPU usage**, because no CPU power reading answers there.
- **CPU cores**: a small history graph for the usage of each core, in [Tiles](#tiles). It needs at least four **Core 1 usage** style readings; Mac17,9 has 18. A Mac with more than 64 logical CPUs offers no per-core usage, so it gets no such screen.
- **GPU**: Area of a GPU temperature, with **Large values on the left**. On Mac17,9, **GPU region 1**.
- **CPU and GPU**: Compare of the two temperatures, when they share one unit.
- **Cooling**: a meter for each fan's speed, or Group **Now** when there are more fans than dials. On Mac17,9, **Fan 1** and **Fan 2**. A fan's target, minimum and maximum speed and **Fan average** are not proposed.
- **Every temperature**: Ambient of the °C readings. It draws up to 48; Mac17,9 has 61.

Each row of the list is one line. A row too long for the panel is cut short, and hovering it shows the whole row.

On a running strip **Build screens** sits beside **Add a screen**, or under **Edit** with two or more screens. **Use these screens** adds the ones ticked, up to eight screens in all. An Equal split has no **Build screens**.

### Equal split pairs

An Equal split offers each pair only when this Mac's sensors fill both halves. On the measured Mac17,9 it offers these four, in this order:

- **CPU and RAM usage**: a [Liquid](#meters-and-events) meter on each half, one filling to **CPU usage** and one to **RAM usage**, in whole percent.
- **CPU and GPU**: each temperature in Area, with **Large values on the left**.
- **Temperature and load**: Compare of the CPU and GPU temperatures on one half, and of **CPU usage** and **GPU usage** on the other.
- **CPU and cooling**: Lanes of the CPU's temperature, usage and power (Trend with one of them), and a meter for each fan's speed, or Group **Now** when there are more fans than the half has dials.

**Temperature and load** needs **GPU usage**, which joins the list after its first value above 0. Until then the pair is not offered.

With no pair, the split starts as before: this dial's reading on the left and an empty right half.

On a running Equal split, **Fill both halves** at the end of the line under the preview offers the pairs the split does not draw yet (with one pair, a **Fill:** link names it). A pair you pick shows in the preview only, and **Cancel** leaves the strip as it is. **Use** puts it on both halves in one change. When a half holds something you made (a graph you built or changed, a name, a **Build screens** screen), **Use** first names that half and asks: **Replace** changes it and **Cancel** keeps it. The pair goes on with no question over an empty half, over both halves as **Fill** left them, and over a left half that is still the strip's start (the reading the strip was made with, alone in Trend, until you change that half's readings). The left half is also the Whole strip's first screen, so the question says when that changes; the Whole strip's other screens stay as they are. **Replace** has no undo.

## What each graph is for

| Graph | Readings | Use it for |
| --- | --- | --- |
| **Trend** | 1 to 3 | A reading over time: a large line for the first, thinner lines for the others. |
| **Area** | 1 to 3 | Trend with a light fill under the highlighted reading. |
| **Compare** | 2 to 4, one unit | Readings against each other on one labeled scale. |
| **Lanes** | 2 or 3 | Readings of different units, one stacked lane and scale each. |
| **Heat** | 1 | One reading as colored time bins. A bin past a limit gets a cap in its alert color. |
| [**Group**](#group) | Up to 32, one unit | Every reading of a group, a filter or a list, picked by a rule. |
| [**Ambient**](#ambient) | Up to 48, any units | Many readings as colored lines, with no numbers or scale. |
| [**Meters**](#meters-and-events) | One per dial | Current values in large digits, each with a bar against its limits. |
| [**Events**](#meters-and-events) | 1 to 4, with alert bands | When a reading passed a limit. |

Tick readings in the order you want them drawn. A graph keeps up to six readings and each style draws the first ones up to its limit; a reading past that stays saved and its row says **not drawn in Trend** (for example). The **Graph** list offers only styles that can draw every ticked reading. A Compare saved with several units still draws them, and says so. A reading the plugin's history memory has no room for says **no history room**.

The graph takes the strip's full height. On a Trend, Area, Compare or Heat graph, the names, the current value, the window's words and **LIVE** or **PAUSED** draw over it at 15 to 24 px, smaller where room is short. Every word has a 1 px outline, and on **Glass**, **Tint**, **Outline** and **Clear** a small tab stands behind each left scale number and the window's words.

### Scale

An automatic scale spans at least 5 °C or 0.05 V, or 2 % of the reading. It starts at zero for power, fan speed, current and data, and runs 0 to 100 for a percentage and 0 to 4 for **RAM pressure**. It grows at once when a reading leaves it and narrows once the readings have fit in half of it for 10 seconds.

**Scale from** and **Scale to** fix either end for readings in the unit shown beside them, such as (°C), (GB) or (Mbps). Type the number in that unit. A blank end follows the readings. When a graph mixes memory and disks, a typed (GB) end counts in steps of 1000, as disks do. A later **°F** switch converts a typed end, and a reading past it colors it.

Readings in more than one unit on a Trend, Area or Compare graph draw in stacked bands, one per unit.

### Readout

**Readout** shows current values in large digits. Group, Ambient, Meters and Events do not offer it.

- **Large values on the left**: the first dial slot shows the values, and the graph takes the rest of the width.
- **Large values only**: no graph, so the **Graph** list goes while it is on. Up to two readings per dial slot draw, spread across the pane. With **Time span** on, each has a line of its window beside its number where the cell leaves room, otherwise under it.

A reading without a current value shows a word instead of digits: **stale**, **not found**, **no value**, **no estimate** for **Time to empty** and **Time to full**, or **please wait** while its value is still on its way. A value inside an alert band takes the alert color.

### Show on the graph, bands and looks

**Show on the graph** (under **Scale and alerts**) turns the **Current value**, **Min and max**, the **Unit**, the **Names**, the **Time span** and **Scale and grid** on or off. **Scale and grid** adds round value ticks, time ticks, gridlines and the window's highest and lowest reading. A box the graph draws nothing for is hidden.

**Alert bands** shade a warn and a critical range behind one reading, up to four per graph (**Add a band**). Each band is drawn only against the reading it names, and its limits are typed in the unit after that name, for example **Disk available (GB)**. A strip's alert bands are its own: the dials' **Warn at** and **Critical at** wait while they are in the strip.

**Background** and **Words in the accent color** work as on a single dial ([Background](sensor-dial.html#background)), set under **Display**, and so do the plugin's own pictures **Stars**, **Dusk** and **Nebula** ([Deck backgrounds](themes.html#deck-backgrounds-stars-dusk-and-nebula)). A new strip follows **Advanced → Shared defaults → Background**.

## Group

**Group** graphs a set of readings, worked out again from this Mac's current reading list on every update. **Readings from** picks the set:

- **The folder of a ticked reading**: every reading in that reading's group (CPU, GPU, Memory, Storage, Network, Battery, Fans or System).
- **Readings matching a filter**: the [detail filter](sensor-details.html#filter-patterns), over the group name and reading label together. Under the field the panel suggests up to four patterns that fit this Mac; on Mac17,9 they are `*core * usage`, `*super core*`, `*gpu region*` and `*fan ?`.
- **A custom list**: the readings you tick, up to 128.
- **Every reading in a unit**: every reading in the unit picked in **Unit**.

A Group draws one unit, the one with the most readings, and says how many it left out (**8 in other units left out**). It draws at most 32 and says so (**32 of 48 shown**). A reading this Mac stops reporting keeps its place and counts as **not found**, and one with nothing to show right now counts as **with no value** (**2 with no value**).

**View** sets how they draw. **Auto** draws a named line each up to 4 readings, a highlighted line over muted lines for 5 to 8, and **Rows** from 9. It never picks **Tiles**.

- **Rows**: a row per reading, time across, on one color scale. A row past a limit has a short bar at its left end, twice as wide for critical.
- **Now**: a bar per reading up to its current value, with limits as lines across. Use it to spot one core temperature above the rest.
- **Spread**: the group's lowest to highest reading at each moment as a band, with its median and the highlighted reading as lines.
- [**Tiles**](#tiles): a small history graph per reading.

On every view but Tiles, with **Current value** on, the first dial slot shows one reading in large digits: the one you highlight, or else the group's highest (its lowest when the limits say lower is worse). **Alert bands** set one warn and critical pair for every reading of the group. For memory readings the pair and the scale count in GB of 1024 steps, as macOS does; with a disk in the group they count in steps of 1000.

A Group keeps history for the window it shows, from its own share of the plugin's memory (768 KiB, about 106 readings of 5 or 15 minutes), and keeps recording for 16 minutes after the graph leaves the screen while the plugin is reading sensors. No Mac source keeps past readings, so a reading the plugin was not already recording fills in from the right edge. A full share says so (**history full: 28 of 32**).

### Tiles

**Tiles** gives each reading its own small history graph. Tiles share one scale and one color ramp by height, blue at the bottom to peach at the top. There is no large readout.

Each reading, **Core 1 usage** and up included, takes one tile, with its name at the top left.

| Mark | What it shows |
| --- | --- |
| Top left | The reading's name, with **Names** on. A name with no room shortens but keeps its number: **Perf core 12** reads Perf 12 or P12. **Battery hottest** reads B hottest where **Hottest core** and **Battery** are there too |
| Top right | The value, with **Current value** on |
| Border and small tab | The highlighted reading |
| Bar along the bottom and an outline | Past a limit from **Alert bands**: 3 px tall for warn, 6 px for critical |
| Dashed and empty | A reading this Mac no longer reports, or one with no value right now |

Words are placed by tile size, labels, dial edges and the scale's widest number, not by the value. A narrow tile shrinks its value, then drops its name, then its value.

## Ambient

**Ambient** draws up to 48 readings, each as a colored line on its own range, with no numbers or scale, so any units can share it. Red-orange is near a reading's highest in the window, through yellow, green and cyan to violet near its lowest.

**Readings from** takes the same choices as Group, and defaults to **Every reading in a unit** in °C. Readings with no value are left out.

It takes history from up to 384 KiB of the Group share (48 readings of 5 or 15 minutes). **Show on the graph**, scale ends and alert bands do not apply. A turn changes the window; a push or touch does nothing.

## Meters and Events

**Meters** spreads the readings in equal cells, up to one per dial the graph spans. Each cell shows the name, the value, a bar from the bottom of its scale to the value and the window's range as a thin band. The scale starts at zero (or below, for a negative reading) and ends at a round number above the readings and limits, at 100 for a percentage, or where **Scale from** and **Scale to** say. A limit is a tick in its alert color, and the bar past it takes that color. Where every cell has room beside its number (up to four readings on a whole + XL, two on a whole + or half a + XL, one in half a +), the name goes there and, with **Time span** on, a line of the window.

**Look** beside **Graph** sets how Meters draws each reading:

- **Thin bar**: the bar described above.
- **Full bar**: a frame as tall as the strip fills from its left end to the value, ended by a 2 px edge in the reading's full color.
- **Liquid**: the same frame fills from its bottom to a straight surface at the level, its color strongest under the surface and fainter toward the bottom.

With **Full bar** and **Liquid**, the name and the value sit beside the frame, so the fill never runs under a word. The fill and the value take the theme's accent color, or a reading's own color; where that color falls short of 4.5:1 the value takes a shade of it that does. On **Clear** the number takes the theme's value color, as the name and the unit do. A percentage always runs from 0 to 100, whatever **Scale from** and **Scale to** say: when every reading in the pane is a percentage or Yes/No, the two fields go, and beside a reading in another unit they stay for that reading. A value past 100 fills the frame and shows its own number. Another unit takes the Thin bar's scale, and its ends show under the value once there is one to show. Marks inside the frame show 25, 50 and 75 % of the scale and, with **Time span** on, the window's highest reading. A limit is a short mark in its alert color. Past it, the fill beyond the limit takes that color, the frame does too, and a bar runs along the bottom: 3 px for warn, 6 px for critical. The value takes the alert color, as on the Thin bar.

**Events** gives each reading a row. It marks when the reading was past its alert band's limit, in the band's color, so each row needs an [alert band](#show-on-the-graph-bands-and-looks). A warn mark is half as tall as a critical mark. A thin line runs along a row only while the reading was watched. The bottom line counts the highlighted reading's events (**3 times past 85.0 °C in 15 min**), and a pressed turn highlights the next reading.

On a strip of one screen, or a half with its own window, choosing Events sets the time window to 15 minutes in the same change; otherwise the window stays as it is. A reading with no alert band has nothing to mark: its row on the strip says **no limit**, and its row in the panel says **nothing to mark: no alert band**.

## Screens

A **Whole strip** keeps up to eight screens and shows one at a time, each a full strip graph with its own settings. An Equal split draws its two graphs and keeps the screens for when the strip is whole again.

- **Add a screen**, beside **This screen**, adds one after the screen on the strip, as a **Group** of **Readings matching a filter**.
- With two or more screens, **This screen** holds the screen before, a list of names with its place (**3 of 8**), the screen after, and **Edit** (**Rename**, **Earlier**, **Later**, **Remove**, **Add**, **Build screens**). On the list, Left and Right show the screen before or after, Home and End the first or last, Option with an arrow moves the screen, F2 renames it and the delete key pressed twice removes it. On a MacBook keyboard, fn+Left Arrow is Home, fn+Right Arrow is End and fn+F2 is F2.
- **The Screens dial**, with two or more screens, is the last dial of the strip (the rightmost one there). Its plain turn moves one screen per detent and stops at the first and the last. Its other gestures still do what the graph does.
- **Sensor Control** keys have **Next screen** and **Previous screen** (both wrap) and **First screen** in the **Strip** group ([The Sensor Control key action](dial-controls.html#the-sensor-control-key-action)).
- **Next screen** moves on by itself **Every 10 seconds**, **Every 30 seconds**, **Every minute** or **Every 5 minutes**, or **By hand** (the default). It skips a screen with nothing to draw and waits while you inspect, while the panel of a dial in the strip is open, and while keys and dials show a status screen instead of readings. A turn, push or touch on the strip, or a **Strip** command, starts its wait again.

A thin line along the top edge has a segment for each screen; a screen off the strip with a reading past its critical limit shows dashed in the critical color. After a change the screen's name and place (**Cooling · 2 of 5**) show for 1.6 seconds.

Moving between screens saves nothing. A screen you come back to within 16 minutes shows its whole window while the history share has room.

## Time windows

A strip graph shows the last **1 minute**, **5 minutes** (the default) or **15 minutes**. In **Equal split** both halves share one window unless you untick **Same window**. Turning a dial changes the window for as long as the plugin runs; the window set in the panel is the saved one.

A reading missed for a moment draws straight across, with no value added. **Brief gaps**, under **Scale and alerts**, sets this for the whole strip: **Connect** (the default), **Connect in color** for a second color, or **Leave gaps**. A gap longer than 2.5 times **Read every** (at least 5 seconds) stays open in every mode, as does a failed read, a reading going missing, a sleep, a pause in reading longer than three **Read every** intervals (at least 5 seconds), or a unit change. Ambient and a meter's line always draw straight across, and Heat, Events and Group's **Rows** and **Now** have no line to connect.

## Controls in a strip

A dial in a strip controls the graph it draws (in **Equal split**, the half it sits under). The dial's hints in the Stream Deck app and **How the strip works** in the panel list these gestures.

| Gesture | Live view | Inspecting |
| --- | --- | --- |
| Turn | Time window | Moves the cursor |
| Pressed turn | Highlights the next or previous reading | Same |
| Push | Inspect at the newest data | Back to live |
| Long push | Nothing | Back to live |
| Touch | Inspect the moment under your finger | Moves the cursor there |
| Long touch | Back to live | Back to live |

On a **Whole strip** with two or more screens, the last dial's plain turn moves between screens instead, on every graph, live or inspecting ([Screens](#screens)).

On a Trend, Area or Heat graph of one reading, with no **Scale from** or **Scale to** typed, a pressed turn widens or narrows the scale for as long as the plugin runs, and a long touch or long push goes back to the automatic scale. The dial's hint ends in **pressed: scale**. On **RAM pressure** the scale stays 0 to 4 and a pressed turn does nothing.

On a **Group** graph a turn picks the reading (past the first, back to the group's highest) and a pressed turn does what a turn does above. A touch on Rows or Now highlights the reading under your finger, and on the first dial slot goes back to the group's highest. A long touch goes back to the group's highest, and to live. On **Tiles** a touch on any dial inspects, a long touch clears the highlight, and a turn past the first reading leaves nothing highlighted.

On a meter, on an Events legend or on large values, a touch inspects the newest moment. Inspecting freezes only the view: the plugin keeps recording, and the strip shows **PAUSED**.

The dial's own gestures, auto cycle, alerts and Link ID wait while it is in a strip. [Sensor Control](dial-controls.html#the-sensor-control-key-action) keys reach a strip with the **Strip** commands, by its **Strip Link ID**, which starts as the Link ID of the dial that made the strip.

These gestures come from the code and its software tests. They have not been checked on a physical Stream Deck + or + XL with Mac Sensors.

## Settings on a running strip

While a dial is in a strip, the **Theme** band and **Display**'s **Text color**, **Background**, **Words in the accent color**, **Decimals**, **°F** and **Unit and decimals per reading** set the strip's own, and the dial's own stay saved. **Reading**, **Alerts** and **Controls** step aside until the dial leaves; the sensor list's reload moves to the strip's **Readings** row (beside **Filter** or **Unit** on a screen with no search).

If another dial's panel changed the strip first, your change is not applied and the status line says so. A new strip's choices save nothing until **Make the strip**; the plugin remembers them for ten minutes, so you can open another dial of the deck and find them there.

### Unit and decimals per reading

A strip keeps its own unit and decimals for each of its readings, as a key or a dial does ([Unit and decimals per reading](sensor-reading.html#unit-and-decimals-per-reading)). A new strip starts with its creating dial's. On any dial of the strip, **Display → Unit and decimals per reading** lists the readings of every screen and both halves. A unit picked there applies to every number the strip draws for that reading, the scale included; readings in different fixed units on one scale leave that scale on Auto. **Same as strip** under **Decimals** follows the strip's **Decimals**.

## Status messages in a strip

A single reading without a value keeps its place and its name, with **no value**, **no estimate**, **please wait** or **not found** beside it. When no sensor data arrives, every dial of the strip shows the same two-line message a dial of its own would, for example **Bridge failed** and **reopen Stream Deck**. The graphs come back with the next successful read. [Status screens](status-screens.html) lists each message and what to do.

While the plugin is only starting to read, or the Mac has just woken, the graphs stay and show **unavailable** in place of values. When other readings are back first, one that is still on its way shows **please wait**, as CPU usage and the transfer rates do for one read after any sleep. A Group or Ambient that has found none of its readings yet shows **unavailable**. Without Tahoma Bold, every dial shows the fixed **Tahoma needed** picture. The panel's preview shows the same message as the strip.

While a message shows, turning, pushing or touching a dial does nothing. Sensor Control keys still reach the strip.

## Missing dials and leaving

A row of circles under the layout choice shows the deck's dials while you make a strip or a dial needs you. The line beside it names one dial and ends in its action (**Dial 3 left the strip**, **Rejoin**); choose a circle to name that dial. A Sensor Dial not in a running strip offers **Add**, and one in another strip offers **Include** while you make a strip and **Move here** on a running one. A dashed circle is a slot that is empty or holds another plugin's action: drag a Sensor Dial there.

A missing dial (taken off the deck, hidden by a dial stack, or on another page) leaves a gap, and the slice next to it says **Dial 3 missing**. The strip draws in full when the dial comes back. A strip comes back by itself when its deck reconnects; a dial removed while the deck was away stays missing. A strip set up for a + XL does not draw on a +, and the other way round: **Use this deck's dials** sets it up for the deck it is on.

Choose **Independent dials** on a dial in a strip and that dial leaves at once; the rest of the strip keeps running and shows the gap. Its panel then offers **Rejoin** and **Every dial leaves** (**Restore the strip** once no other dial is in it). **Rejoin** or **Restore the strip** brings back the newest setup any of its dials holds. A dial off screen when every dial leaves is not changed: the panel says how many, and it comes back in the strip when it shows again.

## Copies and other decks

Each dial carries a full copy of the strip's setup, so a strip travels with an exported or copied profile. A copy on another deck, or a second copy on the same deck, is a separate strip. A dial that receives a different copy asks: **Keep the strip's setup** or **Use this dial's copy**.

One case does not work this way yet. A Sensor Dial copied from a second copy of the profile and pasted onto the page that shows the strip can bring that copy's setup to the whole strip without asking. Nothing is saved until you next change the strip's settings: remove the pasted dial before that, and the strip draws its own setup again. If the pasted copy keeps its own **Background** or **Words in the accent color** from before your last **Use it everywhere**, the strip saves the pasted setup as soon as the dial appears, and removing the dial does not undo it.

## Limits

- Each dial draws its own 200 by 100 slice of the graph, and the app updates the slices one after another, not as one frame. A change can reach one dial a moment before the next.
- The plugin cannot place, move or remove actions. Every slot needs a Sensor Dial you put there.
- The panel's preview shows the layout, not how a particular deck paints it. On a + XL it shows the left half of the strip above the right half.

## Where to go next

- [Sensor Dial](sensor-dial.html): what each dial shows when it is not in a strip.
- [The Sensor Control key action](dial-controls.html#the-sensor-control-key-action): the **Strip** commands.
- [Hardware compatibility](hardware.html): what has run on which deck.
