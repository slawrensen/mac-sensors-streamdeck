---
layout: default
title: Sensor Reading
nav_order: 4
description: "Show one to four readings on a key, add a graph, set alert colors or open a detail page."
---

Show one to four Mac readings on a display key. Add a graph to the one-reading layout, set warning and critical colors, or make a press open a page of related readings.

**Start:** drag **Sensor Reading** from the **Mac Sensors** category onto a key and choose a **Reading**. For the first setup, follow [Getting started](getting-started.html).

| Change | Setting or section |
| --- | --- |
| Number of readings | [Two stacked](#layout-two-readings-on-one-key), [three rows](#layout-three-readings-in-rows) or [four-cell grid](#layout-four-readings-in-a-quad-grid) |
| Graph or gauge | [Graph under the value](#graph-under-the-value-sparkline-bar-ring) and its [Time window](#time-window) |
| Look | [Theme](#theme), [Text color](#text-color) and [Background](#background) |
| Units and decimals of one reading | [Unit and decimals per reading](#unit-and-decimals-per-reading) |
| Alerts | [Warn at and Critical at](#warn-at-and-critical-at), and [limits, timing and snooze](thresholds-alerts.html) |
| Press behavior | [Cycle the statistic or open details](#pressing-the-key) |

![Eight key faces: one reading with a sparkline, two stacked readings, three rows, a four-cell grid with small labels, a CPU usage bar and ring with amber and red zones, and Memory active and Network RX keys with sparklines](assets/img/key-layouts.png)

*Production-rendered sample data: Mac catalog readings, some with custom labels such as CPU super 1 and Network RX, and illustrative values. Rendered with **Accent colors** set to **Theme accent everywhere**, so every graph uses the Void accent instead of the default type accents. Drawn before 1.2: Memory active is now **RAM active**.*

## Settings

The header shows the face the plugin last drew for this key, the reading's name and group, and a data state such as **Live · Mac sensors** or **Saved reading not found**. When the data or the saved selection needs attention, a message under the header names the next step and offers buttons such as **Check again**, **Sensor setup**, **Reload sensor list** or **Pick another reading**.

**Reading** and **Display** open first. The theme strip above them starts open too. **Alerts**, **Press** and **Advanced** start folded, and each folded title carries a one-line summary of what is in force, for example *Warn ≥ 75 °C · critical ≥ 90 °C*. The two buttons at the top right open or fold every section, and Option-click on a section title does the same. The plugin remembers which sections you left open for each kind of panel while it runs. Folds are not saved with any key, and a restart shows the defaults again.

![The Sensor Reading settings panel with the header, the theme strip, the Reading and Display sections open, and Alerts, Press and Advanced folded with their summaries](assets/img/settings-key.png)

*Settings-panel capture of the shipped 1.0.1.0 panel in a simulated host with sample data and **Accent colors** set to **Theme accent everywhere**: Void set on this key, the reading then named CPU super core 1 (now Super core 1) labeled CPU super 1, a sparkline, and sample thresholds of 75 and 90. The current panel adds **Background**, **Unit and decimals per reading** and **Time window** to Display, a **Timing** group to Alerts, and more groups to Advanced; this capture predates them.*

### Settings at a glance

The settings in panel order. Settings marked with a layout appear only for that layout. The detail view's custom tile editor is on [Sensor details](sensor-details.html#editing-custom-tiles).

| Section | Setting | Default | Choices |
| --- | --- | --- | --- |
| Theme strip | Theme | **Default** (follows the shared theme) | Default, Void, Graphite, Ultraviolet, Midnight, Forest, Ember, Paper |
| Reading | **Reading** | none (the key shows **Pick a sensor**) | any reading this Mac reports |
| Reading | **Label on the key** | blank: the reading's own name | any text |
| Reading | **Readings on this key** | One reading | One reading; Two readings, stacked; Three readings, rows; Four readings, quad grid |
| Reading | **Reading 2**, **Label 2** | none, blank | two, three and four readings |
| Reading | **Row 2 shows** | The same stat as row 1 | Always the current value, minimum, maximum or average (two readings) |
| Reading | **Reading 3**, **Label 3** | none, blank | three and four readings |
| Reading | **Reading 4**, **Label 4** | none, blank | four readings |
| Display | **Text color** | Default, which names the shared choice: Theme text (shared) | Default, Theme text, Dimmed, Custom color |
| Display | **Custom text color**, **Dim labels, units and stats** | not set (theme text until picked), unticked | Custom color only |
| Display | **Background** | Default, which names the shared choice: Theme (shared) | Default, Theme, Glass, Tint, Outline, Clear, Stars, Dusk, Nebula; see [Background](#background) |
| Display | **Words in the accent color** | Default: Off (shared) | Default, On, Off; Glass, Tint and Outline only |
| Display | **Stars**, **Sky color** | Default: All (shared), Theme (shared) | All, Few, Off; Theme, Deep, Warmer, Cooler, Mono; Stars, Dusk and Nebula only |
| Display | **Value shown** | Current value | Current value, Minimum, Maximum, Average |
| Display | **Decimals** | Auto | Auto, 0, 1, 2, 3 |
| Display | **°F** (under **Temperature**) | unticked | ticked shows °C readings in °F |
| Display | **Unit and decimals per reading** | Auto, and Same as key | a fixed unit for a memory or disk reading, and the reading's own decimals; see [Unit and decimals per reading](#unit-and-decimals-per-reading) |
| Display | **Graph under the value** | None | None, Sparkline (recent history), Bar (value in its range), Ring (value in its range); one reading |
| Display | **Time window** | Recent samples | Recent samples, 1 minute, 5 minutes, 15 minutes; Sparkline only |
| Display | **Cell colors** | Signal (four hues) | Signal, Pairs, Uniform, or one color per cell; four readings |
| Display | **Show a small label in each cell** | unticked | four readings |
| Alerts | **Warn at**, **Critical at** | blank (Off) | any number, in the unit beside the name |
| Alerts | **Alert when the value drops to or below these numbers (for fans and free space)** | unticked | ticked makes low values alert |
| Alerts | a row for each other reading: **Warn at**, **Critical at**, **Clear by** and a direction box | blank (Off) | two, three and four readings; see [Limits for each reading on a key](thresholds-alerts.html#limits-for-each-reading-on-a-key) |
| Alerts, Timing | **Alert after** | Immediately | Immediately, 2 seconds, 5 seconds, 10 seconds, 30 seconds |
| Alerts, Timing | **Clear by** | 0 | any number, in the unit beside the name |
| Alerts, Timing | **Snooze lasts** | Off (a press keeps its action) | Off, 5 minutes, 15 minutes, 1 hour |
| Press | **A press** | Cycles current, min, max, avg | Opens sensor details; Tap cycles; hold opens details |
| Press | **Readings per tile**, **Title tile text**, **Also go back from this key's own position**, **Details list** | One; blank; ticked; Every reading from this reading's sensor | when a press opens details; see [Sensor details](sensor-details.html) |
| Press | **Add readings**, **Filter** | none; blank | A custom list, or Readings matching a filter; see [Choosing the list](sensor-details.html#choosing-the-list) |
| Press | **Page layout** | every cell holds a reading | cells kept empty on each detail page; see [Page layout](sensor-details.html#empty-cells-page-layout) |
| Advanced, Shared defaults | **Theme** | Void on a new install | the seven presets |
| Advanced, Shared defaults | **Text color** | Theme text | Theme text, Dimmed, Custom color |
| Advanced, Shared defaults | **Shared custom text color**, **Dim labels, units and stats** | not set, unticked | shared Custom color only |
| Advanced, Shared defaults | **Background** | Theme | Theme, Glass, Tint, Outline, Clear, Stars, Dusk, Nebula |
| Advanced, Shared defaults | **Words in the accent color** | unticked | Glass, Tint and Outline only |
| Advanced, Shared defaults | **Stars**, **Sky color** | All, Theme | Stars, Dusk and Nebula only |
| Advanced, Shared defaults | Text font | Tahoma Bold | no other font |
| Advanced, Shared defaults | **Accent colors** | By sensor type | By sensor type, Theme accent everywhere |
| Advanced, Shared defaults | **Data units** | Decimal (KB, MB, GB; rates in Mbps) | Decimal, Binary (KiB, MiB, GiB; rates in MiB/s) |
| Advanced, Connection | **Read every** | 1 second | 250 ms, 500 ms, 1 second, 2 seconds, 5 seconds |
| Advanced, Connection | **Sensor setup** | folded | three first-setup steps |
| Advanced, Calculated readings | **New calculated reading** | none | a sum, average, lowest, highest, difference or ratio of readings; see [Calculated readings](data-sources.html#calculated-readings) |
| Advanced, Support | **Copy support report** | | button |
| Advanced, Configuration documents | **This key's settings**, **Shared settings** | | Copy and Replace |

### Reading

Type part of a reading or group name in **Reading**, or a kind of reading such as `temp`, `fan` or `watt`. A result has to match every word you type, by its group, its name, its kind or its unit:

| You type | The list shows |
| --- | --- |
| `airflow` | The Airflow readings |
| `gpu 3` | GPU 3 and GPU region 3 |
| `cpu temp` | Every CPU temperature, with CPU average first |
| `gpu load` | GPU usage |
| `memory load` | RAM usage |
| `memory used` | RAM used and Swap used |
| `disk free` | Disk available |
| `download` | Network in |

One or two letters look in names only. Results are grouped under CPU, GPU, Memory, Storage, Network, Battery, Fans and System. Each row shows its value when the list loaded and, where it has one, its type, such as Temp, Fan or Power. **Reload the sensor list**, the button beside the box, fetches the list again.

![The Sensor Reading settings panel with cpu typed in the Reading search and the results open under the CPU group: CPU usage, 37.5 %, and Super core 1, 62.4 °C, highlighted](assets/img/settings-picker.png)

*Settings-panel capture of the shipped 1.0.1.0 panel on a simulated host with sample readings and **Accent colors** set to **Theme accent everywhere**. It is not the Stream Deck app's own window.*

Arrow keys move through the results and Return picks the highlighted one. Return with nothing typed and nothing highlighted closes the list and keeps the saved reading. Tab or a click elsewhere closes the list without changing anything.

The key saves the reading's identity, so a change in the list's order never retargets a key. System readings (CPU usage, memory, swap, startup volume, network and storage) have fixed identities. SMC readings (temperatures, fans, power, voltage and current) include the Mac model in their identity, so a profile moved to a different model keeps its system readings and shows **Sensor missing** for SMC readings. The panel then names the model the reading came from: *This reading was saved on another Mac model (Mac16,1), so this Mac cannot show it.* Choose **Pick another reading** and pick the matching one; until you do, the key keeps the saved reading, its label and its colors. [Data sources](data-sources.html) explains identities.

**Sensor missing** / pick again means this Mac does not report the saved reading right now. The key keeps the reading with its label and colors and shows it again when this Mac reports it. The panel offers **Reload sensor list** and **Pick another reading**.

**No value now** under the reading's name means this Mac has the reading, but nothing usable to show at the moment. **Time to empty** and **Time to full** say **No estimate** there. The number shows again as soon as there is one, and there is nothing to change. See [A reading with no value right now](status-screens.html#a-reading-with-no-value-right-now).

What you see in the usual cases:

- CPU usage, Busiest core, each Core usage reading and the network and storage rates need two reads to compute. The key shows **Reading sensors** for about a quarter second when reading starts ([When reading starts and stops](data-sources.html#when-reading-starts-and-stops)), and again for one read after the Mac sleeps.
- The network or storage rates skip one read when the set of network interfaces or storage devices changes, and show **Reading sensors** for that read.
- A failed SMC read removes that reading until a later read succeeds.
- **GPU usage** joins the list after its first value above 0. A key saved on it shows **No value now** until then. After that it stays until the plugin restarts, and an idle graphics processor shows 0.
- **Time to empty** has a number only on battery power and **Time to full** only while charging. Otherwise, and while macOS has no estimate, the key shows **No estimate**.
- A core temperature shows **No value now** while the chip parks that core and the sensor returns a placeholder.

When the whole source is unavailable, the key shows a [status screen](#status-screens) instead.

### Label on the key

Custom text for the key. Leave it blank, or only spaces, to use the reading's own name from the Mac catalog. A short label draws at the largest of three sizes, a longer one steps down, and only a label too wide for the smallest size is cut with an ellipsis. A MIN, MAX or AVG badge sits in its own gap under the label, so it never takes label width.

In the quad grid with small labels turned on, each label becomes a cell label of at most four characters; see [the quad grid](#layout-four-readings-in-a-quad-grid).

### Theme

Pick a theme in the strip under the header: **Default**, **Void**, **Graphite**, **Ultraviolet**, **Midnight**, **Forest**, **Ember** or **Paper**.

- A named theme applies to this key only.
- **Default** follows **Advanced → Shared defaults → Theme**, shared by every Mac Sensors key and dial.
- **Change** opens the shared theme setting. **Make shared** takes its place when this key's theme differs from the shared one: it makes that theme the shared theme and returns this key to Default.

The line above the chips names the theme and where it comes from, such as **Default (shared: Void)** or **Ember (set on this key)**. A key with no reading draws its prompt on black and shows the theme once a reading is picked. [Compare themes and colors](themes.html).

### Text color

How the key's text draws, first in **Display**:

- **Default** *(default)*: follows **Advanced → Shared defaults → Text color**. The option names that setting, for example **Theme text (shared)**.
- **Theme text**: the theme's own text colors, even when the shared setting is Dimmed or Custom color.
- **Dimmed**: the theme's text moved toward the background, for a dark room. Values and units keep a calculated contrast of at least 4.5:1.
- **Custom color**: your exact color for the value. **Custom text color** appears with its hex code; until you pick a color, the key keeps theme text. **Dim labels, units and stats (the value keeps the exact color)** draws labels, units and the stat badge in the same hue closer to the background. Unticked (the default), every text element uses the exact color.

Text color changes numbers, labels and units. Sparklines, bars, rings and their tracks keep the theme or type accent. The stat badge takes the accent with Theme text, a dimmed accent with Dimmed, and your color with Custom color. Warning and critical colors replace every text choice while a key alerts. Details: [Text: Theme, Dimmed or Custom](themes.html#text-theme-dimmed-or-custom).

### Background

A Sensor Reading key fills its whole face with the theme's background, which hides a page picture set in the Stream Deck app behind the keys of a page. **Background**, in **Display** under **Text color**, chooses what the key draws instead. The see-through looks are the dial's ([Background](sensor-dial.html#background)), and three more draw a picture of the plugin's own:

| Background | What the key draws | Text over the picture |
| --- | --- | --- |
| **Theme** | The theme's background, as in earlier versions. | The picture does not show. |
| **Glass** | The theme's background as a panel at 80% opacity. | Built-in text keeps 4.5:1 contrast over any picture, by calculation. |
| **Tint** | The theme's background at 50% opacity, with a 1 px outline on every word and mark. | Built-in text keeps 4.5:1 contrast against its outline, by calculation. |
| **Outline** | No background. Every word, graph and mark gets a 1 px outline: black on the dark themes, the theme's background on **Paper**. | Built-in text keeps 4.5:1 contrast against its outline, by calculation. |
| **Clear** | No background and no outline; labels, units and badges take the value color, and a four-reading key keeps its cell colors. | No contrast floor: it depends on the picture. |
| **Stars**, **Dusk**, **Nebula** | A picture the plugin draws across the whole deck, in place of the page picture ([Deck backgrounds](themes.html#deck-backgrounds-stars-dusk-and-nebula)). | Built-in text keeps 4.5:1 contrast against the brightest color the picture can draw, by calculation. |

Glass, Tint, Outline and Clear show the page picture on a physical Stream Deck: in the Stream Deck app, right-click any key and choose **Set from File...**. The Virtual Stream Deck has no page picture in Stream Deck 7.6.1, so there they show its black key background. A picture set as one key's own icon covers that whole key, readings included.

**Default** is where new keys start. It names the look it follows, for example **Theme (shared)**, and follows **Advanced → Shared defaults → Background**, which is Theme until you change it. A look picked here stays on this key whatever the shared one is ([Shared and per-key themes](themes.html#shared-and-per-key-themes)). On a see-through look the help under the select says *Shows the page picture; an alert still fills the key.*

Background works on every layout (one, two, three and four readings, with or without a sparkline, bar or ring) and on the Back tile. The detail view's tiles follow the look of the key that opened it, as they follow its theme. Without the theme's background, the key draws a few things differently:

- A warning or critical alert still fills the whole key with the alert color: on a key the filled face is the alert, so it never turns see-through.
- Status screens such as **Reading sensors** and **Sensor missing** keep their black face.
- A stat badge sits in a gap the divider, cross or ring leaves open, and on the Back tile the divider starts after the return arrow and a sparkline or bar starts to its right.
- On the three-reading layout, a label that would run into its value is cut to its measured width, so a label with emoji or symbols that Tahoma Bold does not have is shortened a little sooner.
- **Words in the accent color** appears beside its label under Background on Glass, Tint and Outline. **Default** follows the shared **Words in the accent color**, off until you change it, so it reads **Off (shared)**; **On** or **Off** keeps that choice on this key. On, labels draw in the accent color, like the stat badges, and units move halfway to it. Values, quad cell colors, alert colors and a **Custom color** for text do not change.
- On **Stars**, **Dusk** and **Nebula**, **Stars** (All, Few or Off) and **Sky color** (Theme, Deep, Warmer, Cooler or Mono) appear under Background, each starting on the shared choice, for example **All (shared)**. On **Paper** the picture does not draw, and the help says *Paper draws no sky; a dark theme shows it.*
- A **Custom color** for text and chosen quad cell colors stay exactly as chosen and can fall below the floor over a bright picture.
- The settings panel header cannot show your picture, so it previews a see-through key over a checkerboard.

In the Stream Deck 7.6.1 app's window, with a Stream Deck MK.2 attached, Glass, Tint, Outline and Clear showed the page picture, and Stars and Nebula drew their own. That was a development build made before 1.2.0. I have not looked at these looks on the deck's own keys yet. Dusk is checked in renderer tests only ([Hardware compatibility](hardware.html#strip-display-and-deck-backgrounds)).

### Value shown (stat mode)

What the number on the key shows:

| Option | Shows |
| --- | --- |
| **Current value** *(default)* | The live reading. |
| **Minimum** | The lowest value accepted for this reading since the plugin last started reading sensors, with a **MIN** badge. |
| **Maximum** | The highest value accepted since then, with a **MAX** badge. |
| **Average** | The arithmetic mean of the values accepted since then, with an **AVG** badge. |

![Eight key faces. Top row: CPU super 1 with its sparkline at 62.4 °C, then the same key showing MIN 39.9 °C, MAX 63.7 °C and AVG 51.3 °C, each with a small badge. Bottom row: CPU super 1 over GPU 1 at 62.4 and 54.8 °C, then MIN 39.9 and 36.2, MAX 63.7 and 57.3, and AVG 51.3 and 46.1, one shared badge on each divider](assets/img/stat-modes.png)

*Production-rendered sample data with sample session statistics, drawn with **Accent colors** set to **Theme accent everywhere**.*

macOS reports current values only, so Mac Sensors keeps these statistics itself for every reading this Mac reports. Changing pages, opening sensor details and pressing Back keep the statistics, because reading continues for 2 seconds after the last Sensor Reading key, Sensor Dial or detail tile disappears ([When reading starts and stops](data-sources.html#when-reading-starts-and-stops)). Each accepted read adds one sample, including a read that repeats the last value, so the average counts reads and is not weighted by time. On the first read after the plugin starts reading sensors, MIN, MAX and AVG all equal the current value. The statistics follow **Decimals**, **°F** and **Data units** the same way the live value does.

Statistics are kept per reading. Every Sensor Reading key and detail tile that shows the same reading shows the same MIN, MAX and AVG. A key you add, or switch to another reading, shows that reading's statistics at once, including reads made before the change.

A reading's statistics start over:

- after a gap in that reading: a read where it is missing or withheld (invalid, out of range or duplicated), or a failed read of its source, which removes every reading from that source;
- when the reading expires, 15 seconds after its last accepted read, for example across a sleep longer than that;
- when the reading's unit or type changes;
- for CPU usage and the network and storage rates, after any sleep, because they skip one read; the rates also skip one when the set of network interfaces or storage devices changes;
- when the plugin stops reading sensors, 2 seconds after the last Sensor Reading key, Sensor Dial or detail tile disappears (Sensor Control keys do not count). Statistics are kept in memory only, so a plugin restart also starts them over.

Changing **Read every** keeps them; it clears sparklines only. There is no reset for a key's statistics.

A Sensor Dial keeps separate statistics of its own, which can differ from a key's for the same reading; see [Session stats are the dial's own, per reading](sensor-dial.html#session-stats-are-the-dials-own-per-reading).

Alert colors and Bar and Ring fills follow the live value whatever **Value shown** says. A key showing MAX keeps its normal colors while the live value is back under **Warn at**, even when the maximum is past it.

### Layout: two readings on one key

Choose **Readings on this key → Two readings, stacked**, then pick **Reading 2** and an optional **Label 2**. Until Reading 2 is picked, the key keeps one reading.

**Row 2 shows** sets the second row's statistic:

- **The same stat as row 1** *(default)*: a press cycles both rows together, with one badge in the divider.
- **Always the current value**, **Always the minimum**, **Always the maximum** or **Always the average**: row 2 stays put while a press cycles row 1. Each row that shows a statistic gets its own badge on its label line; matching statistics share the divider badge.

Each row shows its own reading's statistics. For a minimum and maximum pair, set **Value shown** to **Minimum** and **Row 2 shows** to **Always the maximum**. Useful pairs are Super core 1 above GPU 1, or Network in above Network out.

**Rules for every multi-reading layout:**

- **Warn at** and **Critical at** are the first reading's limits, and an alert recolors the whole key. Every other reading gets [limits of its own](thresholds-alerts.html#limits-for-each-reading-on-a-key) in a row under them; a key whose rows are empty alerts from its first reading alone.
- **Decimals** and **°F** apply to every reading, except that a reading set under [Unit and decimals per reading](#unit-and-decimals-per-reading) keeps its own unit and decimals. The type accent follows the first reading.
- **Graph under the value** is for one reading only. It stays saved while hidden.
- A reading this Mac does not report shows a dash while the others continue. In two and three rows its row keeps its custom label, or reads *Sensor missing*. If every picked reading is missing, the key shows **Sensor missing** / pick again.
- A reading with no value right now also shows a dash, and its row keeps its own name.
- Changing layouts keeps readings, labels and colors. Reading 2 serves all three multi-reading layouts, and Reading 3 serves both three rows and the quad grid. Switching to One reading draws the single face again.

### Layout: three readings in rows

Choose **Readings on this key → Three readings, rows**, then set **Reading 2** and **Reading 3**, with optional **Label 2** and **Label 3**. Each row has a left-aligned label and a right-aligned value with its unit. The layout needs the first reading and at least one more; an unpicked row stays empty.

All rows show the same statistic and a press cycles them together; the badge appears once, on the first separator. Values share one size, and the value always stays whole. A name with no room beside it becomes a shorter whole name where one fits: **Core 12 usage** reads Core 12, **Perf core 12** reads Perf 12 and **Swap used** reads Swap. When all three names start with the same words, the rows show the rest, such as Active, Wired and Compr. for three RAM readings, or Voltage, Current and Power for the DC in. Two readings do not get the same short name; one is cut with an ellipsis instead. If two rows still look alike, type a label. A label you type is only ever cut. The [multi-reading rules](#layout-two-readings-on-one-key) apply.

### Layout: four readings in a quad grid

Choose **Readings on this key → Four readings, quad grid**. The first reading is top left, **Reading 2** top right, **Reading 3** bottom left and **Reading 4** bottom right. It needs the first reading and at least one more; unpicked cells stay empty.

**Cell colors** in Display tells the cells apart:

- **Signal (four hues)** *(default)*: blue `#4CC2FF`, rose `#FF7E8E`, green `#38CD89` and gold `#D4AB33`.
- **Pairs (top row, bottom row)**: blue on top, rose below.
- **Uniform (accent blue)**: blue in every cell.
- The four color wells set one cell each. The preset reads **Custom** when the four colors match no preset.

**Show a small label in each cell (values then use the text color)** puts a short label in the cell color above each value, and values take the key's **Text color**. With **Custom color**, the labels take the custom color's secondary shade instead of the cell color. Unticked *(default)*, values take the cell colors.

With small labels on, cell labels come from **Label on the key** and **Label 2**, **Label 3** and **Label 4**, or else from the reading's name: its first word, or for a numbered reading the word or its first letter with the number. CPU usage becomes CPU, Fan 1 becomes FAN1, Core 12 usage becomes C12 and Perf core 1 becomes P1. Where two readings on the key would get the same label, they take their first words instead, and where those are the same too, a second letter: Perf core 1 and Perf zone 1 become PC1 and PZ1. Some readings still share a label, such as RAM for RAM used and RAM pressure, or FAN for Fan 1 and Fan 1 target, so type a label for one of them. Labels are upper-cased and cut at four characters, and the label fields say *4 chars max* in this layout. Values compact to four characters at most: decimals drop first, then large numbers shorten, such as 48700 to 49k. A reading set under [Unit and decimals per reading](#unit-and-decimals-per-reading) keeps its exact text instead: those cells draw at one shared size, smaller than the other cells when the text needs it, down to 18 px. A cell whose text needs less than 18 px drops its decimals and draws the whole number at its own size, down to 16 px, leaving the other cells at theirs; a number too wide even then shortens to four characters over its unit.

A press cycles every cell through the same statistic, with one badge at the center. The [multi-reading rules](#layout-two-readings-on-one-key) apply.

The automatic cell colors are lifted for contrast against the background when needed. Colors you pick draw exactly with Theme text and are only blended toward the background with Dimmed; they are never lifted for contrast, so check them on your deck. A **Custom color** text setting replaces the cell colors, and so does a warning or critical alert. [Themes and colors](themes.html#text-theme-dimmed-or-custom) explains color precedence.

### Decimals

- **Auto** *(default)*: precision follows the size of the number. Below 10 shows two decimals, from 10 one, from 100 none, and from 10,000 a k, M, G or T suffix (48700 reads 48.7k).
- **0**, **1**, **2** or **3**: that many decimal places.

Memory, disk and network readings rescale through their own units instead; see [Data units](#data-units). Battery cycles and the battery times read as whole numbers on Auto. **RAM pressure** shows a word, **Normal**, **Warning** or **Critical**, shortened to **Warn** and **Crit** on a four-reading key. Its average is a number, such as 1.33 level. Auto shows most other zeros as 0.00, so a stopped fan reads 0.00 RPM. Choose **0** for fan keys, or give a fan reading its own decimals under [Unit and decimals per reading](#unit-and-decimals-per-reading).

### Unit and decimals per reading

**Unit and decimals per reading** is a folded group under **Decimals** in **Display**, with one row for each reading the key shows: each slot of the chosen layout. A slot that repeats an earlier slot's reading says so and has no choices of its own. A row names its slot and its reading; when two readings share a name, each also carries a short tag that tells them apart. Each row has two choices:

- **Unit**: **Auto** *(default)* picks the unit from the size of the value, as before. A unit picked here stays at any value and never switches to another one; the group's help says *A unit picked here stays at any value.* A memory or disk reading (RAM total, used, free, active, inactive, wired and compr., Swap used, Disk total and Disk available) offers **B**, then **KB**, **MB**, **GB** and **TB** (*Steps of 1000* for a disk, *Steps of 1024, as in macOS* for memory) and **KiB**, **MiB**, **GiB** and **TiB** (*Steps of 1024*). Transfer rates, temperatures, percentages and every other unit stay on **Auto**, and the choice is disabled for them.
- **Decimals**: **Same as key** *(default)* uses the key's **Decimals** and names it, for example **Same as key (Auto)**. **Auto** or **0** to **3** set the reading's own, for any reading.

MIN, MAX and AVG use the reading's unit and decimals too. A [calculated reading](data-sources.html#calculated-readings) has no MIN, MAX or AVG and shows **N/A** for them.

Two readings from the live read on the measured M5 Pro in the [Data units](#data-units) table, through the plugin's formatter:

| Reading | Source value | Auto (Decimal Data units) | GB, 2 decimals | GiB, 2 decimals |
| --- | --- | --- | --- | --- |
| RAM total | 68719476736 B | 64.0 GB | 64.00 GB | 64.00 GiB |
| Disk available | 292596883456 B | 293 GB | 292.60 GB | 272.50 GiB |

A disk in **KB** to **TB** counts in steps of 1000, as macOS shows storage. RAM and swap in **KB** to **TB** count in steps of 1024, as macOS shows memory, so a 64 GB Mac reads 64.00 GB. **KiB** to **TiB** always count in steps of 1024. Rounding works as everywhere else on the face.

On a two-reading key where both readings have their own format, both values draw at one size, the smaller of the two, so two memory readings in GB compare at a glance, and when one value needs a smaller size both take it; a reading that follows the key's **Decimals**, or that drops its decimals to fit, keeps its own size.

When a number is too long for its place in the layout at the chosen unit (a fixed **B** on a reading of many GB, for example), the face drops its decimals, and if the number is still too long, shortens it, keeping the unit and never cutting digits. The row in the settings panel then says what the key shows and which unit fits, in the form *Shows … on this key. TB fits with 2 decimals.* On the three-row layout, more decimals leave less room for the row labels; short labels (**Label on the key**, **Label 2**, **Label 3**) keep the rows apart. With **Ring** under the value, the number also drops its decimals when it would cross the ring.

The format follows the reading, not the slot: moving a reading to another slot keeps its format, and picking another reading for a slot does not carry the old one's over. Detail pages and the Back tile show the formats of the readings the key itself shows; other readings there use the key's **Decimals**.

Changing a unit never re-arms or silences an alert: **Warn at**, **Critical at**, the Bar and Ring ranges and the graph keep using the reading's own number. The limit fields follow the unit you fix here, so with **GB** set you type `50` beside **(GB)** for 50 GB ([Limits, timing and snooze](thresholds-alerts.html#units-the-limits-are-typed-in)). A [strip display](strip-display.html#unit-and-decimals-per-reading) keeps its own unit and decimals per reading, set from a dial of the strip. Mac Sensors 1.0.2.0 and earlier ignore these choices and show Auto with the key's **Decimals**.

### Temperature unit

The **°F** box under **Temperature** converts °C readings to Fahrenheit for display. Every Mac temperature arrives in °C; other units are unchanged. **Warn at** and **Critical at** keep the unit they were typed in, so a key switched to °F converts limits typed in this version: `80` typed in °C fires at 176 °F. Limits saved by Mac Sensors 1.0.2.0 or earlier compare in the unit the face shows until you edit one of them ([Units the limits are typed in](thresholds-alerts.html#units-the-limits-are-typed-in)).

### Graph under the value: sparkline, bar, ring

**Graph under the value** in Display adds one strip under the value. It shows only on the one-reading layout:

- **None** *(default)*: the value alone.
- **Sparkline (recent history)**: a line of the reading's recent samples along the bottom of the key, in the accent color over a filled track, ending in a dot at the newest sample.
- **Bar (value in its range)**: a horizontal gauge showing where the live value sits in its range.
- **Ring (value in its range)**: the same gauge as an arc around the value, opening downward.

Bar and Ring find their range automatically, and there are no bounds to type:

- **Percentages** run 0 to 100: CPU usage, Busiest core, each Core usage reading, GPU usage, RAM usage, Battery charge and Battery health, where the Mac reports them.
- **RAM pressure** runs 0 to 4: Normal fills a quarter, Warning half and Critical all of it, or nearly all once **Critical at** is 4.
- Every other reading spans the values seen: the reading's MIN and MAX since the plugin last started reading sensors (see [Value shown](#value-shown-stat-mode)), the live value, and the recent samples the plugin holds for it, up to 36. The range therefore keeps its width when a **Read every** change clears the samples. While MIN and MAX are still equal, the range has no width, and the fill sits at the halfway point unless a threshold widens it.
- **Warn at** and **Critical at** draw amber and red zones toward the alarmed end: the high end normally, the low end when the direction box is ticked. The range widens to keep a zone visible, with a small margin when a threshold sits at or past the edge.

Zones draw as muted shades: the alert color blended 45 percent toward the key background. They mark positions; the fill on top shows the live value in the accent color. While the key alerts, the whole key takes the alert palette. The zone for the level it is at then shows as plain track, and the other level's zone still draws.

Sparkline notes, for the default **Recent samples** [Time window](#time-window):

- It holds the last **36 samples**, one for each new measurement of the reading. At **Read every** 1 second that covers about the last 36 seconds.
- The line scales to its own lowest and highest sample, so its shape shows how the reading changed recently. Identical samples draw a level line across the middle. Two samples are needed before a line draws.
- Samples keep collecting for a reading a key has shown while any Sensor Reading key, Sensor Dial or detail tile is visible, so a key on another page resumes its line when you return.
- When no reading key, dial or detail tile has been visible for 2 seconds, reading stops and every sparkline is cleared. A page change, opening sensor details or pressing Back inside those 2 seconds keeps every line.
- A missing or failed reading, a change in the reading's type or unit, a status screen, a **Read every** change and a plugin restart clear the history.
- Switching between °C and °F keeps the line unchanged.

### Time window

With **Graph under the value** on **Sparkline (recent history)**, a **Time window** select appears under it:

- **Recent samples** *(default)*: the last 36 readings, spaced evenly, as described above.
- **1 minute**, **5 minutes** or **15 minutes**: the strip under the value becomes a time axis over that span, with now at the right edge.

| Time window | The strip spans | Readings are kept in steps of | One pixel column of the key's strip covers |
| --- | --- | --- | --- |
| **1 minute** | the last 60 seconds | 1 second | about half a second |
| **5 minutes** | the last 5 minutes | 2 seconds | about 2.3 seconds |
| **15 minutes** | the last 15 minutes | 6 seconds | about 7 seconds |

Each step keeps the first, lowest, highest and last reading in it, and the strip draws every pixel column from its lowest to its highest reading, so a spike that lasted one reading still reaches its full height in a 15-minute window. The strip scales to the lowest and highest readings in the window, and a °C and °F switch keeps its shape.

The window moves only when a new reading arrives. The line ends at the last reading, with no line drawn from there to now, and the dot at its end marks the newest reading until the line breaks. The window starts empty when you choose it and fills from the right. A short history stays on the right and is never stretched across the strip: 20 seconds of readings fill the right fifteenth of a 5-minute window.

The line breaks wherever no new reading came in, and each run of the line ends at its last reading. A gap is drawn as a gap, never as zero:

- **A missing reading**: a read in which this Mac did not report the reading, withheld it, or failed to read its source ([Freshness and local history](data-sources.html#freshness-and-local-history)). While keys show a status screen, every line stops.
- **Sleep**: the Mac sleeping, or no Sensor Reading key, Sensor Dial or detail tile visible for longer than three **Read every** intervals (at least 5 seconds), because reading stops then.
- **Unit changes**: when the reading starts arriving in another unit or as another reading type, the readings in the old unit are left out of the window rather than converted, and the line starts again from the right. The key's own **°F** box only changes the display and keeps the line.
- **A skipped read**, unless the next reading arrives within 2.5 times **Read every** (at least 5 seconds). Then the line goes straight across it, and no value is added.

Unlike **Recent samples**, a time window is not cleared when reading stops 2 seconds after the last key, dial or detail tile leaves the deck, or when **Read every** changes: the line breaks there instead. That history lives in the plugin's memory: it is collected while the plugin reads sensors, kept for 16 minutes after the last key or dial showing it leaves the screen, and cleared when the plugin restarts. All windows together are capped at 2 MiB of memory; if a new window would pass that, the key draws Recent samples until room frees up, and the plugin log says so once.

### Warn at and Critical at

In **Alerts**. When the live value reaches **Warn at**, the whole key turns amber with dark text; at **Critical at**, red with white text. The two alert palettes are the same on every theme. Leave a field blank to turn it off; an empty field shows *Off*.

Type each number in the unit beside the field's name: **(°C)** for a temperature, **(GB)** for free disk space, **(Mbps)** for a network rate. For memory, disk, network and storage readings the unit follows the size of the reading when the panel first shows it, and stays put while the panel is open. For a temperature the panel saves the unit with the number, so a later **°F** switch converts it. A comma works as a decimal point (`70,5` is 70.5). Text that is not a number is kept as typed, ignored, and flagged under the field: *Not a number. Alerts ignore this field until it is one.*

The folded Alerts title reads back the comparison in force, for example *Warn ≥ 80 °C · critical ≥ 90 °C*. On a multi-reading key it adds *first reading*, and *own limits on 2 readings* (for example) when other readings have rows of their own; it ends in *warning now* or *critical now* while the key alerts.

On a multi-reading key every other reading gets a row with limits of its own under the fields, and a folded **Timing** group holds **Alert after**, **Clear by** and **Snooze lasts** (for a press while alerting). See [Limits for each reading on a key](thresholds-alerts.html#limits-for-each-reading-on-a-key) and [Timing on a key](thresholds-alerts.html#timing-on-a-key).

See [Thresholds and alerts](thresholds.html) for the full behavior and worked examples with Mac readings.

### Direction

**Alert when the value drops to or below these numbers (for fans and free space)** makes lower worse: the alert fires at or below each number. Use it for fan speed, free disk space or battery charge. Unticked *(default)*, higher is worse, for temperatures, power and CPU usage.

## Pressing the key

By default a press cycles **Value shown**: current, MIN, MAX, AVG, then current again. The badge under the label follows, and the choice is saved to the key, the same as changing **Value shown**. MIN, MAX and AVG are the reading's statistics since the plugin last started reading sensors, as [Value shown](#value-shown-stat-mode) describes; a press changes only which one the key shows and resets nothing. With the default press, a key with no reading ignores it.

On a two-reading key with **Row 2 shows** at its default, a press cycles both rows together. A row pinned to a fixed statistic stays put while the first row cycles. On the three-row and quad layouts a press cycles every reading together.

### A press can open details

![The Press section of the Sensor Reading settings with A press on Opens sensor details, Readings per tile on One, an empty Title tile text, Also go back from this key's own position ticked, and Details list on Every reading from this reading's sensor](assets/img/settings-press-details.png)

*Settings-panel capture of the shipped 1.0.1.0 panel on a simulated host with sample readings and **Accent colors** set to **Theme accent everywhere**. It is not the Stream Deck app's own window.*

**Press → A press** sets what a press does:

- **Cycles current, min, max, avg** *(default)*: the cycle above.
- **Opens sensor details**: on key down, the deck switches to a bundled detail view listing every reading in this reading's group, a custom list, or the readings matching a filter.
- **Tap cycles; hold opens details**: a press released within half a second cycles the statistic; holding for half a second opens details once.

If the key snoozes alerts (**Snooze lasts** under **Alerts**, **Timing**), a press while the key shows an alert snoozes instead of doing its usual action; on **Tap cycles; hold opens details**, the hold still opens details. See [Timing on a key](thresholds-alerts.html#timing-on-a-key).

The first time details open on each kind of deck, Stream Deck asks to install the bundled detail view, and again after an update that changes it. On a deck with no fitting detail view, the panel says *Sensor details are not available on this deck* and a press shows the Stream Deck alert triangle instead. [Sensor details](sensor-details.html) covers what the view shows, its settings and which decks it supports.

The detail view's Back tile is this same Sensor Reading action with its press fixed to returning to the previous profile. Its panel says so under the header, and its Press section holds that note in place of the press choices. Everything else on this page, from the reading and layouts to the theme and thresholds, applies to it. See [Configuring the Back tile](sensor-details.html#configuring-the-back-tile).

## Status screens

A two-line status replaces the value when the key cannot show a reading. The saved reading and settings stay unchanged, and the screen clears on the first read that produces a current reading.

![Seven key status screens: Reading sensors / please wait, Source busy / retrying, Sensor missing / pick again, No sensor data / copy report, Bridge failed / reinstall, Tahoma needed / Open Font Book, and Source error / copy report](assets/img/status.png)

*Production-rendered status screens with sample scenarios, drawn with 1.0.2. Since 1.2 the second line of **Source busy** reads check again, and of **Bridge failed** reads reopen Stream Deck.*

| Key shows | Meaning | What to do |
| --- | --- | --- |
| **Pick a sensor** / in settings | The key works, but no reading is selected yet. | Type in the **Reading** box and choose a reading. |
| **Reading sensors** / please wait | This key's reading has not arrived since reading started or since the Mac woke. | Wait for the next read. |
| **Sensor missing** / pick again | A reading is selected, but this Mac does not report it right now. | Choose **Reload sensor list** or **Pick another reading**; see [Reading](#reading). |
| The name with **No value now** or **No estimate** | This Mac has the reading, but no usable value for it right now. | Nothing. The number shows again as soon as there is one. |
| **Source busy** / check again | 15 seconds after reading started, the first read has still not finished. | Choose **Check again**. |
| **No sensor data** / copy report | Every source answered without a reading, or the last reading is more than 15 seconds old. | Choose **Check again**. If it stays, choose **Copy support report** under **Advanced**, **Support**. |
| **Tahoma needed** / Open Font Book | The plugin could not find the font Tahoma Bold. | Install Tahoma Bold in Font Book, then choose **Check again**. |
| **Bridge failed** / reopen Stream Deck | The native reader for the Node runtime's architecture could not be used. | Quit and reopen Stream Deck. If it persists, see [Keys show Bridge failed](troubleshooting.html#keys-show-bridge-failed). |
| **Source error** / copy report | A read failed in a way that has no more specific screen. | Choose **Check again**. If it stays, choose **Copy support report** under **Advanced**, **Support**. |
| **Needs macOS** / check requirements | The plugin is not running on macOS with an arm64 or x86_64 Node runtime. | See [Installation and requirements](installation.html#system-requirements). |

Key status screens draw on black in every theme. **No value now** and **No estimate** keep the key's own theme and background. [Status screens](status-screens.html) and [Troubleshooting](troubleshooting.html) give every screen, its causes and the full repair path.

## Advanced (shared by keys and dials)

**Advanced** holds five groups. **Shared defaults**, **Connection** and **Calculated readings** are marked **All keys and dials**: they change every Mac Sensors key and dial on every Stream Deck. The folded title summarizes them, for example *Mac sensors · read every 1 s · decimal data units*.

- **Shared defaults:** **Theme**, **Text color** (with **Shared custom text color** and **Dim labels, units and stats**), **Background**, **Words in the accent color** (shown on Glass, Tint and Outline), **Stars** and **Sky color** (shown on Stars, Dusk and Nebula, and while this key or dial draws one of them), the Text font line, **Accent colors** and **Data units**. They apply to every key, dial and [strip display](strip-display.html) left on Default; one with its own choice keeps it. When keys, dials or strips on screen keep a Background or Words of their own, a line under these counts them, with **Use it everywhere** to set them back to Default ([Shared and per-key themes](themes.html#shared-and-per-key-themes)). See [Themes and colors](themes.html).
- **Connection:** **Read every** sets how often the plugin reads the sensors on this Mac: 250 ms, 500 ms, 1 second *(default)*, 2 seconds or 5 seconds. Every reading key and dial updates from that one shared read. Changing it clears sparkline history, and shorter intervals use more processor time. [Data sources](data-sources.html) explains reads and timing. **Sensor setup** folds out three first-setup steps.
- **Calculated readings:** **New calculated reading** adds a sum, average, lowest, highest, difference or ratio of readings, listed under **Calculated (plugin)** in every reading picker. See [Calculated readings](data-sources.html#calculated-readings).
- **Support:** **Copy support report** copies a redacted diagnostics report to the clipboard. Nothing is uploaded. See [Troubleshooting](troubleshooting.html).
- **Configuration documents:** copy or replace this key's settings and the shared settings.

### Configuration documents

Two JSON wells: **This key's settings**, the exact settings this key runs on, and **Shared settings**, marked **All keys and dials**. **Copy** fills an untouched well with the settings of that moment and puts the document on the clipboard; save it to a file to back a layout up. Paste a saved document and press **Replace this key's settings** to restore it or clone it onto another key. Replacing writes the whole document at once and reloads the panel, and fields this version does not know are kept. Text that is not one JSON object is refused and nothing changes.

**Replace shared settings** changes every Mac Sensors key and dial, so its first press only arms it: the button reads *Press again to replace for all keys and dials*, and a second press replaces. A double click only arms it, and leaving the button or editing the document disarms it.

In the key's document each reading identity carries the reading's name after it, so the file stays readable; an identity with no name is a reading this Mac does not report now. Replacing strips the names, and settings always store the bare identity. The wells exist on the Sensor Reading and Sensor Dial panels only; the Sensor Control key holds just a command, a Link ID and a reset scope, so it has no wells; re-enter those by hand.

### Data units

**Data units** sets how byte quantities and transfer rates read on every key and dial:

- **Decimal (KB, MB, GB; rates in Mbps)** *(default)*: sizes in B, KB, MB, GB and TB, and rates in bits per second, bps through Tbps (byte rates times 8). Disks count in steps of 1000 and RAM and swap in steps of 1024, each as macOS shows it.
- **Binary (KiB, MiB, GiB; rates in MiB/s)**: sizes in B, KiB, MiB, GiB and TiB (steps of 1024), and rates in bytes per second, B/s through TiB/s.

Every Mac rate is a byte rate, including Storage read and Storage write, so under Decimal those read in Mbps too.

| Reading in a live read on the measured M5 Pro | Source value | Decimal | Binary |
| --- | --- | --- | --- |
| Disk available | 292596883456 B | 293 GB | 273 GiB |
| RAM total | 68719476736 B | 64.0 GB | 64.0 GiB |
| Network out | 2909517.6 B/s | 23.3 Mbps | 2.77 MiB/s |

Switching Decimal and Binary never changes an alert: a limit set at 50 GB still fires at the same free space. The fields beside **Warn at**, **Critical at** and a dial's bar range show the same limit in the new unit. A [calculated reading](data-sources.html#calculated-readings) made only from memory readings counts in steps of 1024, like them; one that also takes a disk counts in steps of 1000 under Decimal. Data units sets the Auto unit only: a reading with its own unit under [Unit and decimals per reading](#unit-and-decimals-per-reading) keeps that unit.

## Where to go next

- [Thresholds and alerts](thresholds.html): units, direction and worked examples for **Warn at** and **Critical at**.
- [Limits, timing and snooze](thresholds-alerts.html): limits for each reading, **Alert after**, **Clear by** and **Snooze lasts**.
- [Themes and colors](themes.html): the seven presets, text modes and type accents.
- [Sensor details](sensor-details.html): the page a press can open.
- [Sensor Dial](sensor-dial.html): the same readings on a Stream Deck + dial.
