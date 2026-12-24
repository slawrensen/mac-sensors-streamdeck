---
layout: default
title: Sensor Dial
nav_order: 6
description: "The Sensor Dial action shows Mac Sensors readings on the touchscreen above a Stream Deck + or Stream Deck + XL dial."
---

The **Sensor Dial** action shows Mac Sensors readings on the touchscreen above a Stream Deck + or Stream Deck + XL dial. Choose one reading with a range bar, two readings with trend lines, or three compact rows. Turn the dial to change the reading; push and touch it to control the display.

**Requires:** a Stream Deck + or + XL. Set **View** under **Display** for the layout, and **Gestures** under **Controls** for what the dial's inputs do.

Dial gestures have been checked only by software tests and synthetic gesture traces, not on a physical Stream Deck + or + XL ([Hardware compatibility](hardware.html)).

To join the dials of a deck into one graph across the touch strip, or two graphs side by side, see [Strip display](strip-display.html).

![Three Sensor Dial faces: CPU super 1 at 62.4 °C in the one-reading view with its session low 39.9, high 63.7 and a range bar with amber and red zones at the right; the two-row view with CPU super 1 and GPU 1 and their trend lines; and the three-row view with CPU SUPER 1, GPU 1 and FAN 1 under a session line.](assets/img/dials.png)

*Production-rendered sample data with Mac catalog readings under custom labels and illustrative values, drawn with **Accent colors** set to **Theme accent everywhere**. The minimum, maximum and session tag are local session statistics.*

## The touchscreen readout

Each dial draws into its own 200 by 100 pixel segment of the touchscreen, filled with the theme's background. The one-reading view draws four things, top to bottom:

| Element | Shows |
| --- | --- |
| **Title** | Your **Title on the dial**. Left blank, the name you gave the reading with **Rename** in the rotation list, else the reading's own label. A title too wide for the segment is cut to fit. |
| **Value and unit** | The live reading, formatted by **Decimals** (or in the reading's own unit and decimals, set under **Unit and decimals per reading**), with the unit inline. While you view a session statistic instead of the live value, a badge follows the unit: `· MIN`, `· MAX` or `· AVG`. Long text steps down to a smaller size so it stays inside the segment. |
| **Stats line** | `▼ <low>   ▲ <high>   session`: the lowest and highest values this dial has observed for the reading in this session. Byte and rate readings pack it tighter, as `▼<low> ▲<high> session`. `pinned` replaces `session` while the dial is pinned, and `cycle paused` while an auto cycle is set and paused. A line that does not fit at 12 px draws at 11 px; if it still does not fit, `session` is dropped first, then the line is cut. For a reading with its own format the low and high use it; a line too long even at 11 px drops its tag first, then both numbers drop their decimals, then shorten, and are never cut. |
| **Range bar** | A fill showing where the **live** value sits between the bar's two ends, over the warn and critical zones when thresholds are set. |

The bar always follows the live value, even while the number above it shows MIN, MAX or AVG.

A short message takes the whole stats line for about 1.6 seconds, then the line returns:

| Message | When |
| --- | --- |
| A group name, such as `GPU` or `group 2` | A group jump landed in that group |
| `stats reset`, `set stats reset`, `all dials reset` | A reset cleared this reading, the rotation set, or every dial |
| `cycle paused`, `cycle resumed` | The auto cycle was paused or resumed |
| `pinned`, `unpinned` | The dial was pinned or unpinned |
| `stats reset: data gap` | The first live frame after sensor data was unavailable |
| `stats reset: units changed`, `stats reset: reading changed` | The reading on the dial changed its unit or its type, so its session started again |

## Views

**View** under **Display** offers the one-reading face and two multi-row layouts. Both multi-row layouts list what rotation moves through:

- **Overview, two rows (big values and trend)**: two rows with large right-aligned values. The selected row sits on a band with an accent bar at its left edge (the band only on the **Theme** and **Glass** backgrounds). A long label wraps onto a second line; a row whose label fits on one line draws a trend line there when it has room: its last 36 samples, or the span set by [Time window](#time-window-on-the-two-row-view). The footer shows the selected reading's session low and high.
- **Overview, three rows**: one line per reading. A thumb on the left rail marks the reading on the dial and where the visible window sits in the list. The context line carries the shared name, the state tags and the session `▼low ▲high`; names shorten before statistics. Put it above or below the rows with **Context line**, and show or hide the lines between rows with **Separators**. A temporary message replaces the context line for its moment.

<a class="image-link" data-image-viewer href="{{ '/assets/img/settings-dial.png' | relative_url }}" aria-label="Enlarge image: The Sensor Dial settings panel with the dial face in its header showing three rows, the theme strip on Void, the Reading section with Super core 1 on the dial and a rotation of three readings, and the Display section on Overview, three rows with Row labels, Context line, Separators, Color numbers by sensor type and Reading colors." data-image-caption="Settings-panel capture of the shipped 1.0.1.0 panel in a simulated host with sample data. Shared Accent colors set to Theme accent everywhere."><img src="{{ '/assets/img/crops/settings-dial-display.png' | relative_url }}" width="756" height="1462" loading="lazy" decoding="async" alt="The Sensor Dial settings panel header with the dial face showing three rows, above the Display section on Overview, three rows with Row labels, Context line, Separators, Color numbers by sensor type and Reading colors."></a>

*Settings-panel capture of the shipped 1.0.1.0 panel in a simulated host with sample data, showing the header and the **Display** section; the full capture opens from the image. Shared **Accent colors** set to **Theme accent everywhere**.*

Three things keep short labels readable:

- **Shared words move to the context line.** When the visible rows' labels start with the same words, such as `Fan 1 target`, `Fan 1 min` and `Fan 1 max`, the shared part is shown once and the rows read `target`, `min` and `max`. The three-row face puts `Fan 1` on the context line; the two-row face puts it at the end of its footer. Names you type yourself are never shortened, and a reading whose whole label is the shared words keeps it. To keep every label whole, set **Row labels** to **Always full labels**.
- **Values share one right-aligned column.** Units sit in their own column beside it. The three-row face steps the value size down from 20 to 12 px until the widest visible value fits, and each row's label runs up to its own value before it shortens. A wide rate unit in view moves the value and unit columns left together, so the unit is not cut at the screen edge. The two-row face places its columns by the widest visible value.
- **You can rename any reading in the rotation.** Select it in the list under **Readings to rotate through** and press **Rename** in the toolbar under the list (or double-click it, or press F2 in the list, fn+F2 on a MacBook keyboard). Type the new name in the **Name on the dial for ...** field; Return or clicking away saves it, and an empty field goes back to the reading's own name. The name shows on that reading's row and as the dial's title whenever that reading is on the dial, in every view. Removing the reading from the rotation keeps its name for later.

### What the overview lists

The overview has no list of its own. It shows what rotation steps through, in the same order:

- your **rotation set**, if you built one (any size; the view shows a two- or three-row window of it),
- the **active rotation group**, when [rotation groups](dial-controls.html#rotation-groups) steer a plain turn,
- otherwise the readings of the **same sensor group** as the reading on the dial, such as every CPU reading.

Turning works as in the one-reading view: the selection steps through the whole list and is saved, the mark follows it, and the window scrolls with the selection, held at both ends. Auto cycle, alert interrupts, pin, pause, group jumps, touch taps and [Sensor Control](dial-controls.html#the-sensor-control-key-action) keys keep working. A touch tap through MIN, MAX and AVG switches every row to that statistic, each row from its own session, and the stat badge joins the state tags.

On the overviews:

- The range bar and the big value belong to the one-reading view. **Bar from** and **Bar to** are hidden on the overviews and not used there; their values stay saved.
- **Warn at** and **Critical at** still apply, scoped to their unit as always: a row whose live value crosses a threshold shows its value in the alert color, and the alert-aware auto cycle can pull the selection, and so the window, to it.
- **Title on the dial** renames the marked row only, and it clears when the dial moves on to another reading unless **Title when the dial moves on** is **Stays for this dial**. Names given with **Rename** stay with each reading.
- Values are cut at 12 characters, and every row uses this dial's **Decimals** setting, unless a reading has its own format under **Unit and decimals per reading**: its row then shows its own unit and decimals, the footer follows the selected reading's format, and a number longer than 12 characters drops its decimals, then shortens. Units are cut at 4 characters on the three-row face and 5 on the two-row face.
- With fewer readings than rows, the overview lists what there is. The status faces are the same as the one-reading view's.

### Time window on the two-row view

**Time window** (under **View**, two-row overview only) sets what each row's trend covers. **Recent samples** *(default)* spaces the row's last 36 readings evenly. **1 minute**, **5 minutes** or **15 minutes** draws that span of time with now at the right edge, kept in the same 1, 2 and 6 second steps as a key's; the key's [Time window](sensor-reading.html#time-window) has the full rules.

- Each row's trend fills the room left of the values, so its width follows the widest value on the face. A row whose label wraps onto the value line has no trend.
- Each pixel column draws the lowest and highest reading behind it, so a spike that lasted one reading still shows.
- The line ends at the row's last reading, and the window moves only when a new reading arrives.
- A row's window starts empty and fills from the right; a short history stays on the right. A row that scrolls into view starts empty too, unless that reading's window was on screen somewhere in the last 16 minutes.
- The line breaks where no new reading came in, goes straight across a read skipped for a moment, and never draws a gap as zero. A reading this Mac stops reporting, one with no value right now, a status screen, the Mac sleeping and a pause in reading longer than three **Read every** intervals (at least 5 seconds) break it. When a reading starts arriving in another unit, the readings in the old unit are left out and that row's line starts again from the right; the dial's **°F** box only changes the display and keeps the line.

## Reading colors

**Color numbers by sensor type** and **Reading colors** appear under the overview options in **Display** once **View** is on one of the two overviews.

- **Reading colors** offers **Automatic**, **Signal (four hues)**, **Pairs (two hues)** and **Uniform**. A preset colors the listed readings in order. When the colors match no preset, the select shows **Custom**.
- Click a reading's color well to give its number a color of its own. Two temperatures can have different colors.
- **Auto** beside a reading resets that reading; **Automatic** resets every listed reading. A reading without a chosen color follows **Color numbers by sensor type**, or normal text.

The list covers the rotation set (all groups), or the reading on the dial and the rest of its sensor group when there is no set. Colors are saved per reading and follow it through rotation, reordering and groups. Individual reading colors work whatever **Accent colors** is set to, and on Paper. A valid custom text color overrides them, and alert colors override both ([Alerts on a dial](#alerts-on-a-dial)). Switching views, or removing and adding a reading again, keeps its saved color. Labels, units, the footer, trend lines and the selection mark keep their usual styling.

![Two three-row dial faces with the same readings: on the left every number in the theme's text color, on the right the CPU SUPER 1 value in blue, the GPU 1 value in rose and the FAN 1 value in green, with identical labels, units and layout.](assets/img/reading-colors.png)

*Production-rendered sample data, drawn with **Accent colors** set to **Theme accent everywhere**. Only the number colors differ between the two faces; geometry and words are the same.*

<a class="image-link" data-image-viewer href="{{ '/assets/img/settings-reading-colors.png' | relative_url }}" aria-label="Enlarge image: The full Sensor Dial settings panel with View on Overview, three rows, Reading colors on Signal (four hues) with a color well and an Auto button for Super core 1, GPU 1 and Fan 1, then the Alerts, Controls and Advanced sections open." data-image-caption="Settings-panel capture of the shipped 1.0.1.0 panel in a simulated host with sample data, showing individual reading colors. Shared Accent colors set to Theme accent everywhere."><img src="{{ '/assets/img/crops/settings-reading-colors-display.png' | relative_url }}" width="756" height="1184" loading="lazy" decoding="async" alt="The Display section of the Sensor Dial settings with View on Overview, three rows, and Reading colors on Signal (four hues) with a color well and an Auto button for Super core 1, GPU 1 and Fan 1"></a>

*Settings-panel capture of the shipped 1.0.1.0 panel in a simulated host with sample data, showing the **Display** section with individual reading colors; the full panel opens from the image. Shared **Accent colors** set to **Theme accent everywhere**.*

**Color numbers by sensor type** is off by default. It needs **Text color** on **Theme text** or **Dimmed**, and **Accent colors** on **By sensor type** under **Advanced**, **Shared defaults**. Numbers then take their sensor type's accent color. On the Paper theme, and for readings whose type has no accent, numbers keep normal text.

**Theme text** keeps chosen reading colors exact; **Dimmed** dims them. Leave both number-color controls at their defaults to keep normal text. See [Themes and colors](themes.html).

## Background

A dial on **Theme** covers the picture the Stream Deck app can show on the touch strip. **Background** (Display) lets that picture show behind the dial, or draws a picture of the plugin's own. To set a picture, right-click the touch strip in the Stream Deck app and choose **Set from File…** or **Open Background Library**.

**Default** is where new dials start. It names the look it follows, for example **Theme (shared)**, and follows **Advanced → Shared defaults → Background**, which is Theme until you change it. Set that once for every key, dial and [strip display](strip-display.html) left on Default, or pick a look here for this dial only ([Shared and per-key themes](themes.html#shared-and-per-key-themes)).

| Background | What the dial draws | Text over the picture |
| --- | --- | --- |
| **Theme** | The theme's background, as in earlier versions. | The picture does not show. |
| **Glass** | The theme's background as a panel at 80% opacity. | Labels and units draw lighter (darker on **Paper**). Built-in text keeps 4.5:1 contrast over any picture, by calculation. |
| **Tint** | The theme's background as a panel at 50% opacity, and a 1 px outline on every word and mark. | Built-in text keeps 4.5:1 contrast against its outline, by calculation. |
| **Outline** | No background, and a 1 px outline on every word, the range bar, the rail mark and the trend line: black on the dark themes, the theme's background on **Paper**. | Built-in text keeps 4.5:1 contrast against its outline, by calculation. |
| **Clear** | No background and no outline. | No contrast floor. Use a dark, even picture with a dark theme, or a light one with **Paper**. |
| **Stars**, **Dusk**, **Nebula** | A picture the plugin draws across the whole deck, keys and touch strip, in place of the strip picture ([Deck backgrounds](themes.html#deck-backgrounds-stars-dusk-and-nebula)). On these three, **Stars** and **Sky color** appear under Background. | Built-in text keeps 4.5:1 contrast against the brightest color the picture can draw, by calculation. |

![Three touch strips of six dial segments each, every segment showing CPU super 1 at 62.4 °C. The first two strips lie over a picture of orange dust cliffs under a blue field of stars: Theme hides the picture, Glass dims it strongly, Tint shows it at half strength with outlined words, Outline and Clear show it fully, and the sixth segment is the three-row view on Tint. The second strip uses Ultraviolet with the title in its purple accent. The third strip is Paper over a pale gradient.](assets/img/dial-backgrounds-looks.jpg)

*Production-rendered sample data over a picture, not a capture from a device. From left: Theme, Glass, Tint, Outline, Clear, then Tint in the three-row view. Top: Midnight. Middle: Ultraviolet with Words in the accent color. Bottom: Paper over a gradient I made. Picture: the Cosmic Cliffs ([NASA, ESA, CSA, and STScI](https://esawebb.org/images/weic2205a/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), cropped for the strip).*

I drew each face through the Stream Deck app's own SVG engine (QtSvg 6.11.1 from app 7.6.1) at the strip's 200 by 100 pixels and counted what it leaves see-through on the one-reading view. Theme covers every pixel. Glass leaves no pixel fully clear and its panel sits at 80% opacity. Tint's panel sits at 50%. Outline leaves 69.8% of the segment fully clear, and Clear 76.8%.

I also laid every look, in all seven themes, over each dial segment of the 101 touch strip pictures in the Stream Deck app's Background Library (app 7.6.1, Stream Deck + and + XL) and of the Cosmic Cliffs file. On Glass the lowest contrast between a word and the panel beside it was 4.55:1. On Tint and Outline the lowest contrast between a word and its outline was 6.11:1. Clear promises nothing: on the dark themes it kept words at 4.5:1 or better on 31 of those 102 pictures.

The plugin cannot read your picture, so the calculation uses the hardest case: the panel over pure white, or over pure black on **Paper**.

**Words in the accent color** appears under **Background** on Glass, Tint and Outline. **Default** follows the shared **Words in the accent color**, off until you change it, so it reads **Off (shared)**; **On** or **Off** keeps that choice on this dial. On, the title and the selected row's name take the dial's accent color, and units, statistics and other names move halfway to it, each kept at the same 4.5:1 floor. Values, alert colors and a **Custom color** for text do not change.

On Glass, Tint, Outline and Clear:

- In the two-row view only Glass draws the band behind the selected row. The others mark it with the accent rail and the brighter label.
- A **Custom color** for text and chosen **Reading colors** stay as chosen and can fall below the floor over a bright picture.
- The settings panel header cannot show your picture, so it previews a see-through dial over a checkerboard.

A dial's Background does not change Sensor Reading keys: a key has its own **Background** for the page picture ([Background](sensor-reading.html#background)). A [strip display](strip-display.html) takes the same looks. I have not yet judged these looks, or Stars, Dusk and Nebula, on a physical Stream Deck + with Mac Sensors, so how the device shows the picture behind them is not measured here; the art looks are checked in renderer tests only. See [Hardware compatibility](hardware.html#strip-display-and-deck-backgrounds).

## Gestures

These are the **Legacy** preset's gestures, which every dial runs until you pick another preset. [Dial controls and presets](dial-controls.html) covers Elite and Custom, the pressed turn, touch zones, pause and pin, **A stats reset clears** and the Sensor Control key.

| Gesture | Effect |
| --- | --- |
| **Turn** (pressed or not) | Steps through your [rotation set](#rotation-set-ignore-turns-and-auto-cycle) if you built one, otherwise through the readings of the same sensor group as the reading on the dial, wrapping at both ends. The new choice is saved. Does nothing while **Ignore turns** is on or the dial is pinned. |
| **Push** (press the dial) | Resets the session min, max and average. On Legacy this happens the moment the dial goes down. |
| **Touch tap** (tap the screen) | Cycles the displayed number: current, session min, session max, session average, then current again. |
| **Long touch** (touch and hold) | Returns to the live current value. |

Without a rotation set, turns stay in the sensor group of the reading on the dial (CPU, GPU, Memory, Storage, Network, Battery, Fans or System). To reach another group, pick a reading under **On the dial now**, build a rotation set that crosses groups, or use the Elite preset's pressed turn.

## Rotation set, Ignore turns, and Auto cycle

**Rotation set.** Tick readings in the **Readings to rotate through** search (in the **Rotation** group under **Reading**) to build a list. The dial then rotates through only those readings, in list order, wrapping at both ends. Ticking never changes the reading on the dial; the **On the dial now** picker above it does that. The set can mix readings from different sensor groups.

- The ticked readings show as a list under the search, in rotation order. Select one and use **Earlier**, **Later**, **Rename** or **Remove** in the toolbar under the list. In the list, Option with Left or Right Arrow moves the selected reading, Option+Home and Option+End move it to either end, F2 renames it and the delete key removes it. On a MacBook keyboard, fn+Left Arrow is Home, fn+Right Arrow is End and fn+F2 is F2.
- The reading on the dial right now is highlighted. Turn the dial, jump groups or let the auto cycle run with the panel open, and the highlight moves with it.
- A ticked reading this Mac is not reporting right now keeps its place, shows a **missing** pill and is skipped until it returns. One this Mac has, with no value right now, shows a **no value** pill and is skipped until it has one. A reading saved on another Mac model is skipped too, and the note under the list says so: remove it, or tick the matching reading in the search above. The note under the list counts only the readings the dial steps through, for example *Rotation moves through these 3 readings only, in this order.*
- Two listed readings with the same name carry a short tag that tells them apart: a word from the sensor group's name when that differs, otherwise **no. 1**, **no. 2** in the order the reading picker lists them.
- When the reading on the dial is not in the set, a line under the list says the next step leaves it and names where it goes.
- A set with one reading does not move; the note under the list says *Only one reading picked. Rotation needs two or more to move.* When fewer than two listed readings have a value right now, rotation waits until another returns.
- Leave the set empty for the default same-group behavior.
- **Split into groups** under the list turns the set into named [rotation groups](dial-controls.html#rotation-groups): a plain turn then stays inside one group and a pressed turn (Elite) jumps between groups.

**Ignore turns.** A checkbox under **Controls**, shown as **Ignore turns (protects against accidental bumps)**. The dial ignores plain and pressed turns, so a bump cannot move it off your reading. This covers every command a turn carries, including **Cycle stat mode** on Custom. Push, touch, touch zones, the auto cycle, the settings panel and Sensor Control keys still work.

**Auto cycle.** A select under **Controls**: **Off** (default), **Every 5 seconds**, **Every 10 seconds**, **Every 30 seconds**, **Every minute** or **Every 5 minutes**. It steps to the next reading in the rotation set, or in the sensor group when there is no set.

- It runs even while turns are ignored. For hands-off rotation, build a set, tick **Ignore turns** and set a cycle time.
- Any move of the selection, by hand or by the cycle, restarts the timer for a full interval.
- Each step clears a custom title as a manual turn does, unless **Title when the dial moves on** is **Stays for this dial**.
- Timing follows **Read every**: the cycle checks on each read, so a step can land up to one read late.
- While the saved reading is missing, the cycle holds and tries again on the next read. From a reading with no value right now it moves on at its next step. It does not run while paused or pinned.
- **Auto cycle jumps to a critical reading** (under **Alerts**) makes the cycle alert-aware: it holds instead of rotating away while the reading on the dial is critical, and its next step goes to a critical member of the set instead of the next one in order. A manual turn can still move away; the next step returns to a reading that is still critical. Unticked (the default), alerts do not steer the cycle. Only critical counts, not warning. See [thresholds and mixed units](dial-controls.html#thresholds-and-mixed-units).

When the saved reading is missing (a sensor this Mac stopped reporting, or a reading not yet available after a restart), turns, the auto cycle and Sensor Control selection commands leave the dial where it is until the reading returns. A reading that shows **No value now** or **No estimate** does not hold the dial: the same moves take it to the next reading with a value, and only when none in the rotation has one does it stay.

## Session stats are the dial's own, per reading

A dial calculates its own local min, max and average for each reading from the observations it receives, separate from the MIN, MAX and AVG that Sensor Reading keys and detail tiles show ([how those are calculated](faq.html#how-are-min-max-and-avg-calculated-on-a-key)). The average is the sum of accepted observations divided by their count; it is not time-weighted. A repeated display of the same observation does not count again; a new acquisition with the same value does.

- The reading on the dial, every rotation-set member and the readings in an overview's list collect while sensors are being read. Ordinary rotation keeps each reading's session, so turning away and back finds it again.
- A dial that goes off screen (another page or profile) keeps its pause and pin for up to 30 minutes; the plugin keeps the state of the 64 most recently hidden dials. Its sessions are kept too, and keep collecting, while a Sensor Reading key (the Back tile included), another Sensor Dial or a detail tile is visible.
- A missing reading, one with no value right now, or a change of a reading's unit or type, ends that reading's session. A status screen ends every session on every dial; the first live frame afterwards shows `stats reset: data gap` once. The next accepted observation starts a new session.
- With no Sensor Reading key, Sensor Dial or detail tile visible for 2 seconds (Sensor Control keys do not count), the plugin stops reading sensors. A dial that comes back after that starts its sessions again and shows `stats reset: data gap` once; its pause and pin stay within the limits above. A dial that comes back within those 2 seconds, as on a page change, keeps its sessions ([When reading starts and stops](data-sources.html#when-reading-starts-and-stops)).
- **Push** resets the current reading under the Legacy preset. **A stats reset clears** can widen a reset to the rotation set or to every dial. Other presets can put the reset on another gesture.

### How a dial's statistics can differ from a key's

A dial and a Sensor Reading key both count one sample per acquisition and average without time weighting. Both start over when the reading goes missing, when its unit or type changes, and when the plugin stops reading sensors. Their numbers can still differ:

| Difference | Sensor Reading key and detail tile | Sensor Dial |
| --- | --- | --- |
| Reads counted | Every accepted read since the plugin last started reading sensors, including reads before the key appeared or picked the reading | Only reads made while this dial follows the reading (on the dial, in its rotation set or in an overview's list), from when it first followed it |
| Reset | None | A gesture or a Sensor Control key, as far as **A stats reset clears** reaches |
| Status screens | The screen itself resets nothing; a reading removed or expired behind it starts over | Any status screen ends every session on every dial |
| Shared or separate | One set per reading, the same on every key and detail tile | Each dial keeps its own |

## Settings

The panel groups settings under **Strip** (see [Strip display](strip-display.html)), **Reading**, **Display**, **Alerts**, **Controls** and **Advanced**. Its header shows the current face, the reading's name and the data state, for example *Live · Mac sensors*. A name too long for the header is cut with an ellipsis; point at it, or move to it with Tab, to see it whole in a card, and **Copy** puts the reading's name on the clipboard. When something needs fixing, a status message under the header names the repair. The theme strip sits below the header.

The theme strip, **Reading** and **Display** start open; the other sections, **Strip** included, start folded. A folded section summarizes its settings on its title line. **Open all sections** and **Fold all sections** in the header, or Option-click a section title, change them together. The plugin remembers which sections you left open for every Sensor Dial panel until the plugin restarts.

| Section | Setting | What it does |
| --- | --- | --- |
| Strip | **Independent dials**, **Whole strip**, **Equal split** | **Independent dials** (default) keeps each dial on its own reading. **Whole strip** and **Equal split** join the deck's dials into one graph or two. See [Strip display](strip-display.html). |
| Theme strip | **Theme** | **Default** follows the shared theme; a named theme (Void, Graphite, Ultraviolet, Midnight, Forest, Ember, Paper) applies to this dial only. On **Default**, **Change** opens the shared **Theme** under **Advanced**, **Shared defaults**. On a theme picked for this dial, **Make shared** makes it the shared theme and sets this dial back to **Default**. See [Themes and colors](themes.html). |
| Reading | **On the dial now** | A searchable picker over every reading this Mac reports, each with its value when the list loaded; the button beside it reloads the sensor list. The line under it names what else changes the reading on this dial, from the dial's control map, for example *Turns change this too.* Arrow keys browse, Return picks, Tab or a click elsewhere closes without changing anything. |
| Reading | **Readings to rotate through** | The **Rotation** group: a search whose results tick readings in or out, then the ticked readings in rotation order with the **Earlier**, **Later**, **Rename** and **Remove** toolbar, and **Split into groups**. Empty means every reading of the picked reading's sensor group. See [Rotation set](#rotation-set-ignore-turns-and-auto-cycle). |
| Reading | **Title on the dial** | A custom title. Blank uses the reading's own name, or the name given with **Rename**. |
| Reading | **Title when the dial moves on** | **Clears (default)**: a custom title clears whenever the dial moves on to another reading, by a turn, a press or touch set to step, a Sensor Control key or the auto cycle. Picking a reading in the settings panel keeps it. **Stays for this dial** keeps it as a fixed title. |
| Display | **Text color** | **Default** (follows the shared Text color and names it, for example *Theme text (shared)*), **Theme text**, **Dimmed** or **Custom color**. Custom adds **Custom text color** and **Dim labels, units and stats (the value keeps the exact color)**. |
| Display | **Background** | **Default** (follows the shared **Background** and names it, *Theme (shared)* until you change it). **Theme** fills the dial's part of the touch strip with the theme's background. **Glass**, **Tint**, **Outline** and **Clear** show the touch strip picture set in the Stream Deck app. **Stars**, **Dusk** and **Nebula** draw a picture of the plugin's own across the deck ([Deck backgrounds](themes.html#deck-backgrounds-stars-dusk-and-nebula)). See [Background](#background). |
| Display | **Words in the accent color** | Glass, Tint and Outline only: the title and the selected row's name take the accent color, and units, statistics and other names move halfway to it. **Default** follows the shared choice (*Off (shared)* until you change it); **On** and **Off** are this dial's own. See [Background](#background). |
| Display | **Stars** / **Sky color** | Stars, Dusk and Nebula only, under Background: **Stars** (All, Few or Off) and **Sky color** (Theme, Deep, Warmer, Cooler or Mono). Each starts on the shared choice, for example *All (shared)* and *Theme (shared)*. |
| Display | **View** | **One reading** (default), **Overview, two rows (big values and trend)** or **Overview, three rows**. See [Views](#views). |
| Display | **Time window** | Two-row overview only: **Recent samples** (default) spaces each row's last 36 readings evenly; **1 minute**, **5 minutes** or **15 minutes** draws that span of time on each row. See [Time window on the two-row view](#time-window-on-the-two-row-view). |
| Display | **Decimals** | **Auto** (default), or a fixed 0, 1, 2 or 3. Auto shows two decimals below 10, one below 100 and none from 100, and shortens values from 10,000 with k, M, G or T; memory, disk and rate units follow the shared **Data units** setting instead. Battery cycles and the battery times read as whole numbers on Auto, and **RAM pressure** shows a word; its average is a number, such as 1.33 level. |
| Display | **°F** (under **Temperature**) | Shows temperatures in °F instead of °C. |
| Display | **Unit and decimals per reading** | One row per reading the dial can show (the rotation set, else the picked reading's group, the reading on the dial first), so the list stays put while the dial turns. A group of more than 8 readings lists its first 8 and every reading with its own format, and **Show all** under the list shows the rest. Each row sets a fixed unit for memory and disk readings and the reading's own decimals, on every view, its low and high included; **Same as dial** follows this dial's **Decimals**. On a dial in a running strip, the rows are the strip's readings and set the strip's own ([Strip display](strip-display.html#unit-and-decimals-per-reading)). See [Unit and decimals per reading](sensor-reading.html#unit-and-decimals-per-reading). |
| Display | **Row labels** | Overviews only: **Shorten shared words; name on the context line** (default) or **Always full labels**. |
| Display | **Context line** | Three rows only: **Above the rows** (default) or **Below the rows**. |
| Display | **Separators** | Three rows only: **Thin lines** (default) or **None**. |
| Display | **Color numbers by sensor type** | Overviews only: numbers take their sensor type's color. Off by default. See [Reading colors](#reading-colors). |
| Display | **Reading colors** | Overviews only: a preset or individual number colors, with **Auto** to reset a reading. See [Reading colors](#reading-colors). |
| Display | **Bar from** / **Bar to** | One reading only: fixed ends of the range bar, typed in the unit beside their names. Leave blank to follow the session low and high; on **RAM pressure** blank ends are 0 and 4. A decimal comma such as `30,5` works. Anything else is kept as typed, and the field says *Not a number. The bar ignores this field until it is one.* See [Bar range](#bar-range-fixed-vs-session). |
| Alerts | **Warn at** / **Critical at** | Values at which the bar fill, or an overview row's value, turns amber or red. Empty means off. Type each number in the unit beside the field's name, such as (°C), (GB) or (Mbps). A temperature keeps its unit, so a later **°F** switch converts it. |
| Alerts | **Alert when the value drops to or below these numbers (for fans and free space)** | Flips the comparison, for fan speeds and other readings where lower is worse. |
| Alerts | **Auto cycle jumps to a critical reading in the rotation and holds there while it stays critical** | Makes the auto cycle alert-aware. Off by default. |
| Alerts | **Separate limits for** *the reading on the dial* | Gives that one reading its own **Its warn at**, **Its critical at** and direction, in its own unit, through rotation. See [Dial: separate limits, timing and snooze](thresholds-alerts.html#dial-separate-limits-timing-and-snooze). |
| Alerts | **Timing**: **Alert after**, **Snooze lasts**, **Clear by** | **Immediately** (default) or 2, 5, 10 or 30 seconds; how long **Snooze alerts** lasts: 5 minutes, 15 minutes (default) or 1 hour; how far back past the limit a level clears (0 by default). |
| Controls | **Gestures** | **Legacy (default)**, **Elite** or **Custom**. Under it the panel lists what each gesture does on this dial now. Custom adds one select per gesture: **Turn**, **Pressed turn**, **Short push**, **Long push**, **Touch tap**, **Long touch**. See [Dial controls and presets](dial-controls.html). |
| Controls | **Touch zones** | Elite and Custom only: **Off (the whole strip is one tap)** (default), **Two: left and right switch readings**, or **Three: left and right switch, center taps**. |
| Controls | **Ignore turns** | Disables plain and pressed turns, for bump protection. |
| Controls | **Auto cycle** | Steps through the rotation on a timer, every 5 seconds to every 5 minutes. Off by default. |
| Controls | **A stats reset clears** | **This reading only** (default), **The whole rotation set**, or **Every dial, everywhere (use with care)**. |
| Controls | **Link ID** | An optional name. Sensor Control keys whose **Link ID** is this name steer this dial. While the dial is in a strip its Link ID waits, and **Strip** commands reach the strip by its own **Strip Link ID**. |

Under **Alerts**, the folded title line says what is set and, once a threshold is anchored to a unit, ends with that unit, such as *°C readings only*, *memory and disk readings only* or *network and storage rates only*. Thresholds and the manual bar range apply only to readings in the unit that was on the dial when you last changed any of them, so a temperature limit never fires on a fan you rotate to ([Thresholds and mixed units](dial-controls.html#thresholds-and-mixed-units)).

Alerts check the current value, whatever statistic the dial shows. For memory, disk, network and storage readings, type the limit in the unit beside the field: `50` beside **(GB)** is 50 GB. Turning the dial to another memory, disk or rate reading changes that unit to the new reading's. On a reading the limits do not cover, such as a fan, the fields show them as for the first reading in the rotation that they do cover. Switching **Data units** never changes an alert.

### Bar range: fixed vs. session

By default (both fields blank), the bar spans the **session low to high** and widens as new extremes appear. On **RAM pressure** it runs 0 to 4, so Normal fills a quarter, Warning half and Critical all of it, or nearly all with **Critical at** set to 4. Set **Bar from** and **Bar to** to fix the scale instead, for example `0` and `100` for a percentage, or `30` and `90` for a temperature, so a fill position means the same value every time. You can set one end only; the other stays automatic. A range with no width yet (one observation so far) draws the fill at half.

With **Warn at** or **Critical at** set, the bar's track also marks the threshold zones in muted amber and red, toward the alarmed end (the low end when alerts fire on a drop). An automatic end widens to keep the zones visible, with a small margin past the threshold. A manual **Bar from** or **Bar to** is never widened; zones outside it are cut off. The zones stay muted. The fill is the live value at full strength: the accent color normally, amber or red while alerting.

## Alerts on a dial

Dials take the same **Warn at** and **Critical at** thresholds as keys, compared against the **live** value. A dial stays in its theme while alerting; what changes depends on the view:

- In the one-reading view, only the **range bar's fill** turns amber for warning or red for critical. The title, value and the rest of the face keep your theme.
- The two [overview](#views) layouts have no range bar, so an alerting row's **value** takes the alert color, adjusted for contrast against that row's background. On **Ember**, whose own numbers are close to the warning color, a warning row's number sits on an amber field in dark digits.

Alert colors take priority over individual reading colors and a custom text color. See [Thresholds and alerts](thresholds.html).

Under the dial's own limits, **Separate limits for** *the reading on the dial* gives one reading limits of its own, and the folded **Timing** group holds **Alert after**, **Snooze lasts** and **Clear by**. **Snooze alerts** silences the dial's alerts for that long, from a **Custom** gesture or a Sensor Control key; a thin band along the top of the dial marks the snooze. See [Dial: separate limits, timing and snooze](thresholds-alerts.html#dial-separate-limits-timing-and-snooze).

## Status screens

When sensor data is not available, the touchscreen shows a short two-line message in place of a reading:

| Touchscreen | Meaning and next step |
| --- | --- |
| **Reading sensors** / please wait | No reading has arrived since sensor reading started, or since the Mac woke from a sleep longer than 15 seconds. Readings appear after the next successful read. |
| **Source busy** / check again | The first read has not finished 15 seconds after reading started. Choose **Check again** in the settings panel. |
| **No sensor data** / copy report | Every source answered without a reading, or the last reading is more than 15 seconds old. Choose **Check again**; if it stays, choose **Copy support report** under **Advanced**, **Support**. |
| **Needs macOS** / check requirements | The Node runtime is not macOS on arm64 or x86_64. See [Installation and requirements](installation.html). |
| **Bridge failed** / reopen Stream Deck | The native reader could not load. Quit and reopen Stream Deck. If it persists, see [Keys show Bridge failed](troubleshooting.html#keys-show-bridge-failed). |
| **Tahoma needed** / Open Font Book | A fixed image, drawn without Tahoma. Install Tahoma Bold in Font Book, then choose **Check again**. |
| **Source error** / copy report | A read failed in a way no other screen covers. Choose **Check again**; if it stays, choose **Copy support report** under **Advanced**, **Support**. |

Before you pick a reading, the dial shows **Mac Sensors** / **rotate to pick** with the hint *or use the settings panel*; the first turn picks a reading. If the saved reading is not reported by this Mac, the dial shows **Sensor missing** / **waiting** with the hint *reselect in settings*. Turns are ignored there so your saved pick survives; pick another reading in the panel if it is gone for good. A reading this Mac has, with no value right now, keeps its name with **No value now** / **waiting for a value**, or **No estimate** / **waiting for macOS** for **Time to empty** and **Time to full**. In the two- and three-row views its row shows a dash and the bottom line says **No value now**. Turns work there. For a reading saved on another Mac model, the panel names that model and offers **Pick another reading**; until you pick the matching one, the dial keeps the saved reading, its label and its colors. The full list of status screens is on [Status screens](status-screens.html).

## Advanced (shared by all keys and dials)

**Shared defaults**, **Connection** and **Calculated readings** affect every Mac Sensors key and dial.

- **Shared defaults**: **Theme**, **Text color**, **Background**, **Words in the accent color**, **Stars** and **Sky color**, the **Text font: Tahoma Bold** line with its status, **Accent colors** (**By sensor type** or **Theme accent everywhere**) and **Data units** (**Decimal (KB, MB, GB; rates in Mbps)** or **Binary (KiB, MiB, GiB; rates in MiB/s)**), with **Use it everywhere** when keys, dials or strips on screen keep a Background or Words of their own. The key page's [Advanced reference](sensor-reading.html#advanced-shared-by-keys-and-dials) says when each shows. See [Themes and colors](themes.html).
- **Connection**: **Read every**, one of 250 ms, 500 ms, 1 second (default), 2 seconds or 5 seconds. Every key and dial updates from one shared read at this interval; changing it clears trend-line history. Shorter intervals read the sensors more often and use more processor time. **Sensor setup** lists the first steps. See [Data sources](data-sources.html).
- **Calculated readings**: a sum, average, lowest, highest, difference or ratio of readings, listed under **Calculated (plugin)** in every reading picker. See [Calculated readings](data-sources.html#calculated-readings).
- **Support**: **Copy support report** copies a redacted diagnostics report to the clipboard; nothing is uploaded. See [Troubleshooting](troubleshooting.html).
- **Configuration documents**: **This dial's settings** and **Shared settings** as JSON, each with **Copy** and **Replace**. Replace swaps the whole document, reloads the panel and keeps fields this version does not know. **Replace shared settings** changes every Mac Sensors key and dial and asks for a second click.

## Where to go next

- [Dial controls and presets](dial-controls.html): Elite and Custom gestures, rotation groups, touch zones, pause and pin, and the Sensor Control key.
- [Strip display](strip-display.html): one graph across the touch strip, or two side by side.
- [Themes and colors](themes.html) and [Thresholds and alerts](thresholds.html) for the dial's look and alert levels.
- [Dial gestures do nothing](troubleshooting.html#dial-gestures-do-nothing) if a dial does not respond.
