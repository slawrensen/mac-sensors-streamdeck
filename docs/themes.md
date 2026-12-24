---
layout: default
title: Themes and colors
nav_order: 8
description: "Seven themes, shared or per key, with text colors, type accents and dial reading colors."
---

Pick a theme in the strip under a key's or dial's settings header. Choose **Default** to follow the shared theme, or a named preset for that key or dial only.

A key's or dial's **Background** can let a picture set in the Stream Deck app show through ([Background on a key](sensor-reading.html#background), [Background on a dial](sensor-dial.html#background)), or draw a picture of the plugin's own: [Stars, Dusk and Nebula](#deck-backgrounds-stars-dusk-and-nebula).

## The seven presets

![The same CPU super 1 key at 62.4 °C with a sparkline in each of the seven themes: Void, Graphite, Ultraviolet, Midnight, Forest, Ember and Paper](assets/img/themes.png)

*Production-rendered sample data: the Super core 1 reading with the custom label CPU super 1 and an illustrative value. Rendered with **Accent colors** set to **Theme accent everywhere**, so each sparkline shows its theme's own accent instead of the default temperature accent.*

| Theme | Background | Value text | Accent | Notes |
| --- | --- | --- | --- | --- |
| **Void** | `#000000` | `#FFFFFF` | `#4CC2FF` | Black with white values. The shared theme on a new install. |
| **Graphite** | `#1A1C22` | `#F4F6FA` | `#55C7FF` | Dark slate. |
| **Ultraviolet** | `#10061F` | `#F3EDFF` | `#C08BFF` | Dark violet with a lavender accent. |
| **Midnight** | `#071120` | `#EFF6FF` | `#6FCFFF` | Dark blue with a light blue accent. |
| **Forest** | `#05130C` | `#ECFBF2` | `#3FE09A` | Dark green with a green accent. |
| **Ember** | `#000000` | `#FFB84D` | `#E0912F` | Black with amber text and accents. |
| **Paper** | `#E9E6DE` | `#14120D` | `#3B382E` | Light with dark text. Keeps its own accent. |

A theme changes colors only; layout, sizes and positions stay the same. Key status screens such as **Pick a sensor** draw on black in every theme. A dial's status and prompt faces use the dial's theme background, except the fixed **Tahoma needed** image, which is black on keys and dials. [Sensor Dial reading colors](#reading-colors-on-dials) can tell readings apart within one theme.

## Contrast

The built-in text colors are checked by calculation against their own backgrounds:

- With **Theme text** and **Dimmed**, values and units reach at least 4.5:1 on every theme, and labels are never dimmer than units.
- Theme value text reaches at least 12:1, and every theme accent at least 4:1.
- Every type accent reaches at least 4:1 on each theme it can appear on.
- Alert value text calculates to about 7.6:1 on the warning amber and about 5.6:1 on the critical red.

These floors do not cover a **Custom color** for text, which draws exactly as chosen, or cell and reading colors you pick for a quad grid or a dial, which draw exactly with Theme text and are only blended toward the background with Dimmed. The automatic quad cell colors are lifted to 4.5:1 when needed.

Over a picture, the floor depends on **Background**. On **Glass** it is calculated against the panel over the hardest picture, pure white (pure black on **Paper**). **Tint** and **Outline** keep it against the 1 px outline behind each word. **Stars**, **Dusk** and **Nebula** keep it against the brightest color the picture can draw. **Clear** has no floor: text sits on the picture alone. A key in alert keeps its alert face on every look.

Contrast is a calculation. Legibility at arm's length on a physical Stream Deck has not been checked; see [Hardware compatibility](hardware.html). Check a custom color on your own deck.

## Shared and per-key themes

Set the shared theme in **Advanced → Shared defaults → Theme**. It applies to every Mac Sensors key and dial set to **Default**, on every Stream Deck.

A named preset stays local. One dial can keep Ember while the rest follow Midnight. On a key, the strip and **Text color** are described in [Sensor Reading](sensor-reading.html#theme); on a dial, in [Sensor Dial](sensor-dial.html#settings).

**Background**, **Words in the accent color**, **Stars** and **Sky color** under **Advanced → Shared defaults**, on the key and the dial panel alike, set the shared look for every key, dial and [strip display](strip-display.html) whose own choice is **Default**. One with its own choice keeps it. **Words in the accent color** shows there on Glass, Tint and Outline, and **Stars** and **Sky color** on Stars, Dusk and Nebula. Below them, a line counts the keys, dials and strips on screen that keep their own choice, for example *4 dials and 1 strip use their own background.* **Use it everywhere** (press it twice: the first press reads *Press again to use it everywhere*) sets every Mac Sensors key, dial and strip back to **Default** for Background (with its Stars and Sky color) and Words in the accent color only: the ones on screen at once, the others the next time they appear. A choice made after that stays.

If no shared theme was ever saved and the plugin finds existing settings at its first start, such as a profile with configured keys imported into a new install, the shared theme starts as Graphite instead of Void. Pick any theme to replace it.

### Precedence

A key's or dial's own theme wins over the shared theme. Choose **Default** to make it follow again.

A stored theme name this version does not know, for example from a configuration document made by a newer version, draws Void and stays stored. The theme line shows it as unknown, such as *"neon" (unknown; draws Void)*, and the help under the strip says *This version does not know that theme; the key keeps it stored until you pick one.*

### The Default chip

**Default** follows the shared choice. Its chip shows the shared theme's colors with a dashed frame and a link mark, which set it apart from the preset it currently uses. The theme line says where the colors come from, such as **Default (shared: Void)** or **Ember (set on this key)**.

- **Change** opens the shared Theme setting.
- **Make shared** appears when this key's or dial's theme differs from the shared one. It makes that theme the shared theme first, then returns the key or dial to Default, so its look does not change. The theme line then reads **Default (shared: Ember)**, and a screen reader hears, for example, *Ember is now the shared theme, was Void. This key follows it.* If you pick another theme for the key while the shared settings save, the key keeps that newer choice.

Folding the strip keeps the chosen chip and its source on screen. A key with no reading shows the theme once a reading is picked; until then the strip's help says *Shows on the key once a reading is picked.*

![The theme strip with Void set on this key, the Default chip with its dashed frame, and the Text color select on Theme text (shared)](assets/img/settings-key.png)

*Settings-panel capture of the 1.2.0.0 panel in a simulated host with sample data and **Accent colors** set to **Theme accent everywhere**. Void is set on this key while the shared theme is also Void, so **Make shared** is hidden.*

## Deck backgrounds: Stars, Dusk and Nebula

These three looks are checked in renderer tests. **Stars** and **Nebula** also each drew their picture on a key in the Stream Deck 7.6.1 app's window with a Stream Deck MK.2 attached, on a development build made before 1.2.0. I have not looked at them on the deck's own keys, or checked that the parts line up there ([Hardware compatibility](hardware.html#strip-display-and-deck-backgrounds)).

**Stars**, **Dusk** and **Nebula** are the last three choices under a key's or dial's **Background**, in a strip display's **Background**, and under **Advanced → Shared defaults → Background**. Instead of showing a picture set in the Stream Deck app, the plugin draws its own: one picture across the deck, of which each key and dial draws its part. Each part is placed from Elgato's published layout of the device's display, so a cloud, the glow or the band of stars continues behind the gaps between keys and into the touch strip.

![Four Stream Deck + layouts of eight keys over a strip graph: Stars on Void with small stars and a faint band, Dusk on Midnight with a blue glow brightest on the lower keys, Nebula on Ultraviolet in violet and blue, and Nebula on Forest in green and teal. The clouds and the glow carry on from key to key and into the strip.](assets/img/deck-backgrounds.png)

*Production-rendered sample data, not a photograph of a device. Each face sits where Elgato's published layout of the Stream Deck + puts it. **Accent colors** set to **Theme accent everywhere**.*

| Background | What the plugin draws |
| --- | --- |
| **Stars** | The theme's background with a faint diagonal band and small stars of different sizes and brightness; a few have a soft glow. |
| **Dusk** | One soft glow rising from below the keys, brightest on the lower key rows and fading toward the top, in two colors that follow the theme (blue to violet on Void, Graphite and Midnight; violet to blue on Ultraviolet and Ember; green to teal on Forest), with a few early stars in the dark part. The touch strip draws the same glow at a fifth of its light, so the strip stays dark under its words. |
| **Nebula** | Soft clouds in two colors that follow the theme (blue and teal on Void, Graphite and Midnight; violet and blue on Ultraviolet and Ember; green and blue on Forest), over the theme's background made darker, with a few faint stars. The clouds stop where the theme's value color would lose its lead over the labels, so they are fainter on Ember than on the cool themes. |

- **Same sky every time.** Each deck draws its own picture, chosen from the device's id, and draws the same one every time the plugin starts. Nothing moves: a face changes only when its readings do.
- **Text.** Built-in values, units, labels and statistics keep 4.5:1 contrast against the brightest color the picture can draw behind them (a calculation), so labels and units draw lighter than on Theme. No star is drawn under a word. A **Custom color** for text stays exact.
- **No alert colors.** The picture never uses amber, orange or red, and a key in alert keeps its alert face.
- **Devices.** Keys and dials line up on the Stream Deck + XL and +; keys on the Stream Deck XL, the 15-key Stream Deck, the Neo and the Mini. The Mini is checked in a renderer test, not on a physical Mini. On another device, and for a key inside a Multi Action, each key draws its own small picture that does not line up with its neighbours. Keys of other plugins and empty cells do not show the picture.
- **Stars and Sky color.** On these three looks, **Stars** (All, Few or Off) sets how many stars draw and **Sky color** (Theme, Deep, Warmer, Cooler or Mono) moves the picture's colors. Both are also in **Advanced → Shared defaults**. The **Stars** look keeps at least Few, so Off draws Few there.
- **Paper** draws Theme with any of the three looks. The panel says so under **Background**: *Paper draws no sky; a dark theme shows it.*
- **Cost.** The picture is drawn as SVG with each key image: no image files. On a full + XL page it adds at most 1.6 KB per key image at the median (a unit test).

For a photograph of your own, set it as the page or touch strip picture in the Stream Deck app and choose **Glass**, **Tint** or **Outline**, so built-in text keeps its 4.5:1 floor over it. The plugin ships no pictures.

## Text: Theme, Dimmed or Custom

Set **Display → Text color** for one key or dial, or **Advanced → Shared defaults → Text color** for the shared default.

| Choice | Result |
| --- | --- |
| **Default** | Follows the shared Text color. The option names it, such as **Theme text (shared)**. Keys and dials only. |
| **Theme text** | The theme's text colors, even when the shared choice is Dimmed or Custom color. The shared default. |
| **Dimmed** | Values move 42 percent and labels, units and badges 30 percent toward the background. A value or unit that would fall below 4.5:1 is lifted back to it. |
| **Custom color** | The value uses your exact color. With **Dim labels, units and stats** ticked, labels, units and the stat badge use the same hue 35 percent closer to the background. Unticked *(default)*, every text element uses the exact color. |

Until you pick a custom color, theme text is drawn and the hex beside the well reads *not set: theme text until picked*; the well starts at the theme's value color. The shared choice has its own **Shared custom text color** and **Dim labels, units and stats**.

A valid custom color takes priority over quad cell colors, dial reading colors and detail tile colors. A custom color that is not a valid #RRGGBB value, for example from a pasted configuration document, draws theme text. Alerts take priority over every text choice.

Text and accents are separate. **Text color** changes numbers, labels and units. Sparklines, bars, rings and tracks keep their accent. The stat badge counts as text: it takes the accent with Theme text, a dimmed accent with Dimmed, and the custom color with Custom color.

## Text font

Faces use Tahoma Bold. **Advanced → Shared defaults** shows **Text font: Tahoma Bold**, and there is no second font to choose. A different font choice saved in the shared settings, for example by a configuration document, is kept and not used: the line under **Text font: Tahoma Bold** then reads *Tahoma Bold is used. Your saved font setting is kept.* and the folded summary says *Tahoma (saved font kept)*.

Tahoma Bold ships with macOS. The plugin asks macOS for the font named Tahoma-Bold on each read of the system counters. If that font does not resolve, keys show **Tahoma needed** / Open Font Book from a pre-rendered image, and dials show a matching setup image, instead of drawing readings in a substitute font. Install Tahoma Bold in Font Book, then choose **Check again**. See [Tahoma Bold prerequisite](installation.html#tahoma-bold-prerequisite).

## Type accents

**Advanced → Shared defaults → Accent colors → By sensor type** *(default)* colors sparklines, bars, rings and stat badges by reading category. Numbers, labels and units keep their Text color. **Theme accent everywhere** turns category accents off. On a dial, numbers take type accents only with **Color numbers by sensor type** on; see [Reading colors on dials](#reading-colors-on-dials).

![Eight Sensor Reading keys whose trend lines take their sensor type's color: CPU super 1 and GPU 1 in rose, Fan 1 in cyan, System total in gold, CPU activity in violet, RAM active in magenta, Network RX in blue, and Free space in the Void theme's sky-blue accent](assets/img/accents.png)

*Production-rendered sample data with **Accent colors** on **By sensor type**, the default.*

| Category | Accent | Mac readings in the measured M5 Pro catalog |
| --- | --- | --- |
| Temperature | Rose (`#FF7E8E`) | Every °C reading whose label has no Memory or RAM: CPU cores and zones, GPU, Battery, SSD, Wi-Fi, Airflow left and right |
| Fan | Cyan (`#3FBEDD`) | Every RPM reading: Fan average, and Fan 1 and Fan 2, each with its target, min and max |
| Power | Gold (`#D4AB33`) | Watt readings: System total, DC in power and Battery power |
| Load | Violet (`#B195FF`) | CPU usage, Busiest core, Core 1 usage and up, and GPU usage |
| Network | Blue (`#6FA7FF`) | Every byte-rate reading: Network in and Network out, and Storage read and write |
| Memory | Magenta (`#CE8BE0`) | Any reading whose label contains the word Memory or RAM: RAM total, used, usage, free, active, inactive, wired, compr. and pressure. Macs that report them also have RAM voltage, RAM power or RAM temperatures here; the measured M5 Pro reports none of these |
| Clock | Green (`#38CD89`) | No Mac reading in this release |

Swap used, Disk total and Disk available, DC in voltage and DC in current, and Battery cycles, health, charge and times keep the theme accent. Storage rates take the Network accent because the category comes from the unit. On a multi-reading key the accent follows the first reading.

**Paper always keeps its dark accent** (`#3B382E`), whatever **Accent colors** says.

## Reading colors on dials

The Sensor Dial's overview views, two rows and three rows, can give each reading its own number color under **Reading colors**: **Automatic**, **Signal (four hues)**, **Pairs (two hues)**, **Uniform**, or a color for each reading. A color belongs to the reading's identity, so reordering a rotation never moves it.

**Color numbers by sensor type** uses the type accents above for the numbers. It needs **Text color** on Theme text or Dimmed and **Accent colors** on By sensor type. A color you pick draws exactly with Theme text and is blended toward the background with Dimmed. A valid custom text color replaces reading colors, and warning and critical colors replace both. Details: [Sensor Dial](sensor-dial.html).

![Two Sensor Dial overview faces with rows CPU SUPER 1, GPU 1 and FAN 1: uniform white numbers on the left, blue, rose and green numbers on the right, with the same labels, units and layout](assets/img/reading-colors.png)

*Production-rendered sample data: Mac catalog readings, the first with the custom label CPU super 1, and illustrative values. Only the number colors differ. Rendered with **Accent colors** set to **Theme accent everywhere**.*

## Alert colors take priority

Set **Warn at** or **Critical at** in the Alerts section. The [threshold guide](thresholds.html) explains units, direction and examples.

| Level | Key background | Key value text | Dial bar fill | Dial overview value |
| --- | --- | --- | --- | --- |
| Warning | Amber (`#E8940D`) | Near black (`#1C1200`) | `#E8940D` | `#E8940D`, lifted to 4.5:1 on its row when needed |
| Critical | Red (`#CB2114`) | White (`#FFFFFF`) | `#CB2114` | `#FF3B30`, lifted to 4.5:1 on its row when needed |

A key recolors its whole face from the alert palette, background, labels, units, accent and track included, on every theme. A dial keeps its theme: the single view's bar fill takes the alert color, and an overview view colors the alerting row's value. On **Ember**, a warning row puts its number in dark digits on an amber field, because Ember's own numbers are close to the warning color.

Custom text, type accents, quad cell colors and dial reading colors do not replace alert colors. Physical recognition across displays and color-vision differences has not been established.

## Where to go next

- [Sensor Reading](sensor-reading.html#theme): the theme strip and **Text color** on a key.
- [Sensor Dial](sensor-dial.html#reading-colors): reading colors and the dial's settings.
- [Thresholds and alerts](thresholds.html): when the alert colors appear.
