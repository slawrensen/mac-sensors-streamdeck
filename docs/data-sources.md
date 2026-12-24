---
layout: default
title: Data sources
nav_order: 10
description: "Where each reading comes from, macOS system counters or the SMC, and when a value counts as fresh."
---

Every reading on a key, dial or detail tile comes from one of three local sources on this Mac: macOS system counters, SMC readings taken by the plugin's own native reader, or battery and drive health from public IOKit interfaces. A few more readings are computed by the plugin from SMC readings of the same read. Each read asks the system counters and the SMC, and asks the health source when at least 1.5 seconds have passed since it was last asked. There is no source setting to choose and no separate sensor application. Which readings exist depends on the Mac model and macOS version.

For requirements and the Tahoma Bold prerequisite, see [Installation and requirements](installation.html). For what was measured on which Mac, see [Hardware compatibility](hardware.html).

<span id="system-counters-and-smc-readings"></span>

## System counters, SMC readings and battery and drive health

| Property | **System counters** | **SMC readings** | **Battery and drive health** |
| --- | --- | --- | --- |
| What they are | Processor and graphics use, memory, swap, startup volume space, and network and storage byte counters that macOS keeps | Temperatures, fan speeds, voltages, currents and power from the System Management Controller (SMC) | Battery charge, time estimates, cycle count and health, and the internal SSD temperature |
| How they are read | Public macOS calls: `host_processor_info`, `host_statistics64`, `sysctl`, `statfs`, `getifaddrs`, and the statistics the storage drivers and the graphics accelerator publish in the IOKit registry | The `AppleSMC` IOKit service, with read-only commands, for a fixed table of keys | Public IOKit calls: `IOPSCopyPowerSourcesInfo`, `AppleSmartBattery` registry properties and the NVMe SMART plug-in from the macOS SDK |
| Picker groups | CPU, GPU, Memory, Storage, Network | CPU, GPU, Memory, Storage, Battery, Fans, System | Battery, Storage |
| On the measured M5 Pro | 37 readings: 13 read directly, 24 worked out from two reads | 68 readings, plus 6 computed from them | 4 readings, and a fifth while macOS has a battery time estimate |
| On another Mac | The same collectors run; a counter macOS does not return is left out | Depends on the model and chip (see [SMC readings](#smc-readings)) | No battery readings without an internal battery; no drive reading without exactly one internal NVMe drive that reports SMART |
| Minimum, maximum, average | Not provided; Mac Sensors keeps its own from its reads | Not provided; Mac Sensors keeps its own from its reads | Not provided; Mac Sensors keeps its own from its reads |
| Access needed | No administrator access | No administrator access, privileged helper or driver | No administrator access, privileged helper or driver |

No source keeps a history, so Mac Sensors keeps statistics for every reading itself. A key with **Value shown** on **Minimum**, **Maximum** or **Average**, or a press that cycles to them, shows the lowest, highest or average value accepted for that reading since the plugin last started reading sensors. They start over after a gap in that reading; see [How are MIN, MAX and AVG calculated on a key?](faq.html#how-are-min-max-and-avg-calculated-on-a-key) Dial statistics are separate local observations; see [Sensor Dial](sensor-dial.html#session-stats-are-the-dials-own-per-reading).

The plugin only reads. The native reader has no command that writes an SMC key or changes a fan, sends the drive only the SMART read, and exposes no hardware handle to the rest of the plugin.

### System counters

| Reading | Group | Shown in | How the plugin gets it |
| --- | --- | --- | --- |
| CPU usage | CPU | % | Share of processor ticks that were not idle between two reads, across every core |
| Busiest core | CPU | % | The highest usage of any one logical CPU between the same two reads |
| Core 1 usage, Core 2 usage and so on | CPU | % | The same share for each logical CPU, numbered in the kernel's order. A Mac with more than 64 logical CPUs gets **CPU usage** and **Busiest core** only |
| GPU usage | GPU | % | The load percentage the Mac's graphics accelerator publishes in the IOKit registry |
| RAM total | Memory | GB | Installed memory (`hw.memsize`) |
| RAM used | Memory | GB | App memory, wired memory and compressed memory added together, from the kernel's page counts |
| RAM usage | Memory | % | RAM used as a share of RAM total |
| RAM free, RAM active, RAM inactive, RAM wired, RAM compr. (compressed) | Memory | GB | The kernel's page counts for each category, times the page size |
| RAM pressure | Memory | Normal, Warning or Critical | The kernel's memory pressure level (`kern.memorystatus_vm_pressure_level`) |
| Swap used | Memory | GB | Swap in use (`vm.swapusage`) |
| Disk total, Disk available | Storage | GB | Size and space available on the startup volume, the one mounted at `/` |
| Network in, Network out | Network | Mbps | Change in received and sent bytes between two reads, summed over Ethernet-type interfaces named `en0`, `en1` and so on |
| Storage read, Storage write | Storage | Mbps | Change in bytes read and written between two reads, summed over the block storage drivers, without mounted disk images and RAM disks |

GB and Mbps stand for the size that fits: a key moves to MB, TB, kbps or Gbps with the value, and **Data units** on **Binary** shows GiB and MiB/s.

**Memory sizes match macOS.** A 64 GB Mac shows RAM total as 64.0 GB. Memory and swap count in steps of 1024 on **Decimal**, and also when you set KB, MB, GB or TB for that reading. Disks count in steps of 1000.

**RAM used can read lower than Activity Monitor's Memory Used.** On the measured M5 Pro each of its three parts matched Activity Monitor to 0.02 GB, but Activity Monitor's own total read 1.1 to 1.8 GB higher in four of five looks. What it adds is unknown.

**RAM pressure shows a word.** The number behind it is 1 for Normal, 2 for Warning and 4 for Critical, and limits compare that number: set **Warn at** to 2 and **Critical at** to 4. A key with four readings shortens the words to Warn and Crit. The level comes from a kernel value Apple does not document, so a Mac without it has no RAM pressure reading.

**GPU usage appears once the GPU has been used.** The plugin leaves it out until the first value above 0, because a Mac Studio with the M5 Ultra reports 0 even at full load ([Stats issue 3812](https://github.com/exelban/stats/issues/3812)). From then on 0 % is an idle GPU and shows as 0, also when you come back to a page, until the plugin restarts. A Mac where no accelerator reports it, or more than one does, has no GPU usage reading. Each value covers the time since any app last asked, so a second monitoring app that reads GPU usage can make it drop to 0 for a moment. I have measured it on the M5 Pro only.

**Core numbers do not name a kind of core.** **Core 1 usage** is the first logical CPU the kernel lists. It does not belong to the temperature **Super core 1** or **Perf core 1**, and nothing in the name says which cluster it is on.

Network and storage rates are totals for the Mac. They are not split by application, interface or drive. Only interfaces named `en` followed by a number count, so loopback, VPN tunnel and bridge interfaces are left out. A mounted disk image is not counted, because the drive that holds its file already counts those bytes.

CPU usage, Busiest core, each Core usage reading and the four rates are worked out from two reads. They are left out of a read when there is no valid pair:

- the first read after reading starts (see [Counter rebaseline](#counter-rebaseline));
- the first system counter read after one that failed or arrived too old, which starts a new pair;
- a counter that went down, which means it was reset or started over;
- a change in which interfaces or storage drivers are counted;
- a sleep between the two reads, detected when the time elapsed and the time awake differ by more than 50 ms;
- for the storage rates, any counted storage driver that reports no byte counts, on every read where it does so;
- for the network rates, no interface named `en` followed by a number, or a counted interface whose byte counters macOS does not return.

When a worked-out reading is left out, a key showing only that reading shows **Reading sensors** until the next read brings it back, for 15 seconds at most. It shows **Sensor missing** while the system counter read fails, or when macOS does not return the counters it needs. Its sparkline starts again. A core that counted no tick between two reads shows **No value now** instead.

**Network counters are 64-bit from 1.0.2.0.** The plugin reads each interface's 64-bit byte counters from the kernel's interface table, so the network rates carry on when an interface passes 4 GiB. 1.0.1.0 and earlier read 32-bit counters, which start again from zero at 4 GiB, and showed no network rate for the read in which that happened.

### SMC readings

The native reader opens the `AppleSMC` service and, for each key in its table, asks for the key's type and size once per connection, then reads its value on every read. A key the SMC reports as not found is not asked for on every read: the reader asks again after 1 read, then 2, 4 and so on, and from then on once every 65 to 96 reads, which is 65 to 96 seconds at the 1 second default. Its transport accepts three read-only SMC commands and rejects any other command before it reaches the SMC. It checks the reply's length and firmware status, decodes the types `flt`, `fpe2`, `ui8`, `ui16`, `ui32`, `ioft` and eleven signed fixed-point types (`sp78`, `sp87`, `sp96`, `spa5` and seven more), and withholds anything else. 1.0.2 decoded `sp78` only. Published key dumps show the others behind CPU package and Package total on MacBooks with a T2 chip and System total on 2017 and 2019 iMacs; I have not measured an Intel Mac.

The table lists 326 rows. A Mac is asked only for the rows that apply to it, 110 at most, and a key that its SMC does not have is left out.

| Applies to | Rows | Readings |
| --- | --- | --- |
| Every Mac | 55 | CPU and GPU diode and proximity, Virtual diode, Battery and Wi-Fi temperatures; RAM voltage and DC in voltage; CPU and GPU high side, DC in and battery current; CPU package, CPU total, Package total, Package (SMC), GPU, Intel GPU, battery, DC in, RAM and system power; Fan 1 to Fan 8, each with its target, min and max speed |
| Mac computers with Apple silicon | 5 more | Airflow left, Airflow right, SSD and Battery 2 temperatures; DC in rail power |
| One chip family (next table) | 8 to 36 more | Per-core CPU temperatures and GPU temperatures; memory temperatures on M4 and on M1 Pro, Max and Ultra |
| Mac17,9 with the t6050 chip only | 24 more | Battery gauge, Airflow top, Trackpad, Pad actuator, Charger, Power supply, Ports left and Ports right temperatures; GPU region 1 to 4; Super zone 1 to 12, more sensors in the super core cluster |

The chip family is taken from the CPU name macOS reports (`machdep.cpu.brand_string`), for example `Apple M2 Max`. A family table applies only when the whole name is one it lists:

| Chip | Rows | Readings |
| --- | --- | --- |
| Apple M1 | 8 | CPU sensor 1 to 7, Eff zone 1. No GPU or RAM temperature |
| Apple M1 Pro, M1 Max, M1 Ultra | 18 | Perf core 1 to 8, Eff core 1 and 2, GPU 1 to 4, RAM 1 to 4 |
| Apple M2 | 11 | CPU sensor 1 to 8, Eff zone 1, GPU 1 and 2 |
| Apple M2 Pro, M2 Max, M2 Ultra | 15 | Perf core 1 to 8, Perf zone 1 to 4, Eff zone 1, GPU 1 and 2 |
| Apple M3 | 17 | CPU sensor 1 to 8, Eff core 1 and 2, Eff zone 1, GPU 1 to 6 |
| Apple M3 Pro | 27 | CPU sensor 1 to 12, Eff core 1 to 3, Eff zone 1, GPU 1 to 8, SoC sensor 1 to 3 |
| Apple M3 Max, M3 Ultra | 36 | CPU sensor 1 to 12, Eff core 1 and 2, Eff zone 1 and 2, GPU 1 to 8, SoC sensor 1 to 12 |
| Apple M4 | 23 | Perf zone 1 to 8, Eff core 1 to 4, GPU 1 to 8, RAM 1 to 3 |
| Apple M4 Pro, M4 Max | 33 | Perf core 1 to 10, CPU sensor 1 to 10, Eff core 1 and 2, GPU 1 to 8, RAM 1 to 3 |
| Apple M5 | 23 | CPU sensor 1 to 11, Eff zone 1 to 4, GPU 1 to 8 |
| Apple M5 Pro, M5 Max | 26 | Super core 1 to 6, Perf core 1 to 12, GPU 1 to 8 |
| Apple M5 Ultra | 26 | CPU sensor 1 to 18, GPU 1 to 8 |
| Apple M6, M6 Pro, M6 Max | 30 | Super core 1 and 2, Super zone 1 and 2, Perf core 1 to 4, Perf zone 1 to 4, Eff zone 1 to 3, GPU 1 to 12, SoC sensor 1 to 3 |
| Apple A18 Pro | 8 | Perf core 1 and 2, Eff core 1 and 2, GPU 1 to 4 |

The names follow one pattern on every chip:

- **Super core**, **Perf core** and **Eff core** name a sensor after one super, performance or efficiency core.
- **Super zone**, **Perf zone** and **Eff zone** are sensors on that core cluster that I cannot tie to one core.
- **CPU sensor** is a CPU temperature whose core and cluster I cannot name.
- **SoC sensor** is a sensor on the chip that follows no one core cluster. It is in the System group and does not count toward **CPU average** or **Hottest core**.

Every reading name fits whole on a key at its smallest label size, so the number stays on the face.

#### Where the chip rows come from

I have measured one Mac: a MacBook Pro (Mac17,9) with the 18-core M5 Pro, 6 super and 12 performance cores. 68 of its 110 rows answer. On every other chip the rows rest on public evidence. When your Mac is not the measured one, the plugin log records `This Mac reads the m2 chip family sensor table, which has not been measured on this Mac.` with its own family name. [Hardware compatibility](hardware.html#send-a-reading-report-from-your-mac) says how to send me which keys your Mac answers.

- **The starting point** for the common, Apple silicon and chip family rows is the sensor table of [Stats](https://github.com/exelban/stats) by Serhiy Mytrovtsiy. The fan rows and DC in rail are not from that table.
- **The corrections** for M1, M2, M3, M4 Pro, M4 Max, M5 and M6 in 1.2 come from key dumps and load runs that owners published with [iSMC](https://github.com/dkorunic/iSMC), and from Stats issues. [The native reader's evidence table](https://github.com/slawrensen/mac-sensors-streamdeck/blob/main/native/hwmac/TESTING.md#native-120) names the file or issue behind each change. One M3 Ultra owner and one M5 Ultra owner have published key reports ([SiliconScope issues 93 to 95](https://github.com/kennss/SiliconScope/issues/93)); the 1.2 tables were not built from them, only checked against them.
- **The M5 Pro and M5 Max core rows** follow my own measurement. A load on the six super cores alone warmed 18 `Tp` keys by 17 to 19 °C within 10 seconds, all alike, while Stats names 12 of those keys performance cores. The core rows use the keys that follow TG Pro's Super Core and Performance Core columns through CPU and GPU load swings.
- **A 15-core M5 Pro** (5 super and 10 performance cores) is also a Mac17,9. It reads the same rows, so a saved key keeps working, but I have not measured it: its support report says `source`, its chip family rows take the 10 to 120 °C window, and its computed readings cover the rows that answered.

A table lists a fixed set of rows. A chip with fewer cores can answer for fewer, on a chip with more cores the readings cover only the listed ones, and a name can be wrong for a chip I have not seen. What the public evidence says about single chips:

- **M4 Pro and M4 Max.** A single **Perf core** or **CPU sensor** key can show **No value now** while the Mac is idle. The chip parks its performance core sensors in two banks, and a parked one reports exactly 40.0 °C, which the plugin withholds. **CPU average** and **Hottest core** cover whichever sensors are awake; at idle that can be **Eff core 1** and **Eff core 2** alone. Pick one of those two for a key that keeps a number.
- **M3 Pro.** **GPU 1** to **GPU 8** can have no value while the GPU is idle. In one public load run they came and went, and had a value once the GPU was under load; in another they had one throughout. I have not measured an M3 Pro, so I do not know whether a key shows **No value now** or **Sensor missing** then. Leave the key as it is: once the GPU is in use, the number can take up to 96 reads to return.
- **M4.** The chip has four performance cores and answers on eight sensors there. In a public load run on a Mac mini all eight warmed alike, 12 to 14 °C, while the efficiency cores' four warmed 4 to 5 °C. Which belong to which core is unknown, so they are **Perf zone 1** to **8**.
- **M2.** The chip has four performance cores too, and the one public dump has seven of the eight **CPU sensor** rows. **CPU sensor 5** is the one it lacks, and shows **Sensor missing** there.
- **M3 Max.** **SoC sensor 5** and **6** repeat **SoC sensor 1**, and **11** and **12** repeat **SoC sensor 7**. They stay in the list so a saved key keeps its sensor.
- **M3 Ultra.** On the one 28-core chip with a public report, **SoC sensor 5** and **11** do not exist and show **Sensor missing**, **6** repeats **1** and **12** repeats **7**.
- **M5 Ultra.** On the one 30-core chip with a public report, **CPU sensor 9**, **10** and **14** and **GPU 4** do not exist and show **Sensor missing**.
- **Ultra chips.** An M1, M2 or M3 Ultra reads the same table as the Max chip, which can cover only part of its cores. On an M1 Ultra, **CPU average** and **Hottest core** cover **Perf core 1** to **8** and **Eff core 1** and **2**, half of the chip.
- **M5 Pro and M5 Max.** **GPU 8** answers in none of the public reports of these chips, and not on the Mac I measured. It is in the table for the base M5 and the M5 Ultra.
- **MacBook Neo (A18 Pro).** **GPU 1** to **4** can have no value while the GPU is idle.
- **M2 Pro and M2 Max.** A performance row can show **No value now** while its cores are parked.
- **M1.** The rows come from a 13-inch MacBook Pro. MacBook Air, Mac mini and iMac with the M1 are not confirmed. **CPU sensor 4** warms less under load than the other six.
- **M6.** Each performance core has two sensors, and which two share a core is not settled. **Perf core 1** to **4** is one sensor per core either way. The evidence is from two Mac mini computers with the base M6. I have not checked the 10-core M6 in the iMac with two ports, which has three performance cores. M6 Pro and M6 Max are in the table for chips Apple has not shipped.

#### Keys saved with 1.0.2 on another chip

This table lists, for each chip, the readings whose sensor is gone or now has another number or another kind of name. A chip that is not in it keeps every sensor under the same number. A saved key keeps its sensor where 1.2 still lists it, and only the name changes. Otherwise it shows **Sensor missing**: open its settings and choose **Pick another reading**.

Most of the missing ones never answered in 1.0.2 either. In the public dumps, only GPU 1 to 4 on an M3 Pro and CPU performance core 6 and 8 on an M4 Pro or M4 Max showed a value. [What changed in 1.2](whats-new-1.2.html#saved-keys-by-chip) leaves out the ones that never did.

| Chip | Saved in 1.0.2 as | Now |
| --- | --- | --- |
| M1 | Any CPU core, GPU or Memory temperature | **Sensor missing**. Pick **CPU sensor 1** to **7** |
| M2 | CPU performance core 1 to 8 | The same sensors, named **CPU sensor 1** to **8** |
| M2 | CPU efficiency core 1 to 4 | **Sensor missing**. Pick **Eff zone 1** |
| M2 Pro, Max, Ultra | CPU efficiency core 1 to 4 | The same sensors, named **Perf zone 1** to **4** |
| M3 | CPU efficiency core 3 | The same sensor, named **Eff zone 1** |
| M3 | CPU efficiency core 4, CPU performance core 1 to 12, GPU 1 to 8 | **Sensor missing**. Pick **CPU sensor 1** to **8** or **GPU 1** to **6** |
| M3 Pro | CPU efficiency core 3 and 4 | The same sensors, named **Eff zone 1** and **Eff core 3** |
| M3 Pro | GPU 5, 6 and 7 | The same sensors, named **SoC sensor 1** to **3** in System. They read lower than the GPU under load, so pick **GPU 1** to **8** for the GPU |
| M3 Pro | CPU efficiency core 2, CPU performance core 1 to 12, GPU 1 to 4 and GPU 8 | **Sensor missing**. Pick **Eff core 2**, **CPU sensor 1** to **12** or **GPU 1** to **8** |
| M3 Max, Ultra | CPU efficiency core 3 and 4 | The same sensors, named **Eff zone 1** and **2** |
| M3 Max, Ultra | CPU performance core 1 to 12 | The same sensors, named **SoC sensor 1** to **12** in System. They read lower than the cores under load, so pick **CPU sensor 1** to **12** for the cores |
| M4 | CPU performance core 1 to 8 | The same sensors, named **Perf zone 1** to **8** |
| M4 Pro, Max | CPU performance core 7 | The same sensor, named **Perf core 10** |
| M4 Pro, Max | CPU performance core 5, 6 and 8, CPU efficiency core 3 and 4 | **Sensor missing**. Pick **Perf core 1** to **10** or **Eff core 1** and **2** |
| M5 | CPU sensor 3, 6, 9 and 12 to 15 | **Sensor missing**. The other eleven keep their sensor and are numbered 1 to 11 |
| M6 | CPU super core 2, 3 and 4 | The same sensors, named **Super zone 1**, **Super core 2** and **Super zone 2** |
| M6 | CPU performance core 1 to 8 | The same sensors, named in that order **Perf core 4**, **Perf zone 2**, **Perf core 1**, **Perf zone 3**, **Perf zone 1**, **Perf core 2**, **Perf zone 4** and **Perf core 3** |
| M6 | CPU efficiency core 1 to 6 | The same sensors, named **Eff zone 1** to **3** and **SoC sensor 1** to **3** in System |

**CPU average** and **Hottest core** cover the new set of core sensors on these chips, so they can read differently than in 1.0.2: higher on an M3, and lower for **Hottest core** on an M4 Pro or M4 Max while its first bank of sensors is awake.

A virtual machine, an Intel Mac and a chip the table does not list are asked only for the 55 rows every Mac gets, plus the 5 Apple silicon rows on Apple silicon, and the plugin log records `This model uses common typed sensors; its generation-specific catalog is not qualified.` A Mac without fans need not report fan readings. For the state of Intel validation, see [Hardware compatibility](hardware.html).

Each kind of reading has a range. A value outside it is withheld, never shown:

| Kind | Unit | Accepted range |
| --- | --- | --- |
| Temperature | °C | -50 to 150 |
| Chip family temperature on a Mac I have not measured | °C | 10 to 120 |
| Virtual diode, which reads about -40 to -70 in public dumps of some Intel iMacs | °C | 10 to 150 |
| Fan | RPM | 0 to 30,000 |
| Voltage | V | 0 to 100 |
| Current | A | -500 to 500 |
| Power | W | -1,000 to 2,000 |
| Count (battery cycles) | cycles | 0 and up |
| CPU and GPU usage | % | 0 to 100 |
| RAM pressure | level | 1, 2 or 4 |
| Battery time estimate | min | 0 to 6,000 |
| Percent (battery charge, battery health, RAM usage) | % | 0 to 200 |

A successful zero stays zero; an idle power rail or a stopped fan can read 0. Two power readings are the exception, because a running Mac always draws power. **System total** at exactly 0 W is withheld, and **DC in power** at 0 W is withheld in the same read; a key on either then shows **No value now**. Two owners of a Mac Studio with the M5 Ultra reported both at 0 under load ([Stats issue 3759](https://github.com/exelban/stats/issues/3759)). On that Mac pick **DC in rail**, which read about 7 % below a wall meter there. In the public dumps from M4 and M6 desktops, **DC in rail** equals **DC in power**. The measured M5 Pro does not have it.

**Battery power** can read far too low while charging: owners of an M1 and of a 2019 Intel MacBook Pro reported that to Stats (issues [3776](https://github.com/exelban/stats/issues/3776) and [3577](https://github.com/exelban/stats/issues/3577)). I have not measured it while charging.

On a Mac other than the measured Mac17,9, chip family temperatures (per-core CPU, GPU and memory) have a narrower window. Stats treats a CPU reading below 10 °C or above 120 °C as a broken sensor, naming M2 chips, and drops a temperature that reads 0. Mac Sensors applies one window to all three kinds, withholds a value outside it for that read, and never shows the one from the read before. Battery health can pass 100 % because a new battery can hold a little more than its design capacity.

If the `AppleSMC` service is missing or cannot be opened, the SMC readings are left out and the system counters keep working. The support report records the error under `sourceErrors`. A transport failure closes the SMC connection, and the next read opens it again.

These are not offered: CPU and GPU clocks, CPU and GPU power on Apple silicon, and HID temperature sensors. The SMC of the measured M5 Pro has no key for CPU or GPU power. The HID registrations had duplicate identities and invalid values, and the other power and clock channels found were metadata without a qualified meaning. A value that can be decoded is not offered unless its meaning is known.

### Computed readings

The plugin computes these readings from the SMC readings of one read:

| Reading | Group | Unit | On the measured Mac17,9 (6 super and 12 performance cores) | On any other Mac or core layout |
| --- | --- | --- | --- | --- |
| CPU average | CPU | °C | Mean of its 18 core temperatures (Super core 1 to 6 and Perf core 1 to 12) | With a chip family table: mean of the core, zone and CPU sensor temperatures accepted in that read. Without one: not offered |
| Hottest core | CPU | °C | Highest of the same 18 | With a chip family table: highest of the same rows. Without one: not offered |
| Fan average | Fans | RPM | Mean of Fan 1 and Fan 2 actual speed | Mean of the fan speeds accepted in that read, when there are at least two |
| Battery hottest | Battery | °C | Higher of Battery and Battery 2, its two battery temperature sensors | Not offered |
| Mac average | System | °C | Mean of a fixed list of 37 temperatures: the 18 cores, the 4 GPU regions and 13 others, with Battery counted three times | Mean of every SMC temperature accepted in that read that lies between 10 and 120 °C, when there are at least two |
| Hottest sensor | System | °C | Highest of the same temperatures. The Super zone sensors and GPU 1 to 8 are not in the list, so one of them can read higher | Highest of the same temperatures, when there are at least two |

Fan target, minimum and maximum speeds are never inputs. On the measured M5 Pro I compared these with TG Pro's log, which holds whole degrees every 2 seconds, over 530 samples through CPU and GPU load swings: CPU average was within 1 °C of TG Pro's CPU Average in 94.7 % of them, and Mac average within 1 °C of its Computer Average in 89.4 % and within 2 °C in 99.8 %. TG Pro's Computer Average covers one drive reading this list does not: its SSD (NAND I/O) column, which equals its SMART drive column in 99.4 % of those samples. Mac Sensors reads that value as **SSD SMART** from the health source, and a computed reading uses one SMC read only. No SMC key tracks it: the closest, `TN00`, equals it after rounding in 57.2 % of the samples.

TG Pro lists four battery temperatures on this Mac. I logged the SMC beside TG Pro every 2 seconds for 12 hours on 2026-11-10 and 11, 21,600 samples over a 5.5 °C swing, and rounded as TG Pro does:

| TG Pro column | Mac Sensors reading | Same whole degree |
| --- | --- | --- |
| Battery | **Battery hottest** | 21,600 of 21,600 |
| Battery Management Unit | **Battery** | 21,600 of 21,600 |
| Battery Proximity | **Battery 2** | 21,600 of 21,600 |
| Battery Gas Gauge | **Battery gauge** | 21,600 of 21,600 |

The SMC carries each battery sensor twice, and TG Pro changed which copy it logs once without restarting, between a 40 minute run and this one. In the 1,200 samples of the earlier run the same pairs agreed in 1,187, 1,187, 1,074 and 1,185, and never differed by more than 1 °C after rounding. So these readings are the same sensors TG Pro shows, and a 1 °C difference is the two copies updating at different moments. One limit: on other days in TG Pro's logs from this Mac, for example 2026-09-03, its Battery Gas Gauge column read up to 2 °C below its Battery column in most rows. I have not measured which sensor it logged then.

A computed reading follows its inputs:

- On Mac17,9 with its measured core layout each one is computed only when every input of its fixed list was accepted from the same SMC read: valid, a finite number, inside its range, not duplicated and less than 15 seconds old. If any input is missing or withheld, the computed reading is left out of that read. Its key shows **No value now** when every input held back is only waiting for a value, and **Sensor missing** when one is missing.
- On another Mac the plugin cannot know ahead which of the table's rows the chip has, and a row can fail a read on its own. These readings cover the rows accepted in that read, so a read in which one was withheld averages one fewer. A read in which too few were accepted leaves them out. A temperature outside 10 to 120 °C counts as a broken or idle sensor for Mac average and Hottest sensor, even where the reading itself is accepted.
- A computed reading is never computed from a value kept from an earlier read.
- Its acquisition time is that of its oldest input, so it expires no later than that input.
- A failed or expired SMC read removes it with the SMC readings.
- It keeps its own MIN, MAX and AVG, which start over after a read in which it was left out.

For one CPU temperature on a key, **CPU average** or **Hottest core** is the steadier choice on a Mac I have not measured: a single core row shows **No value now** for any read in which that core was withheld.

### Battery and drive health

| Reading | Group | Unit | How the plugin gets it |
| --- | --- | --- | --- |
| Battery charge | Battery | % | Current capacity as a percent of maximum capacity, from the battery `IOPSCopyPowerSourcesInfo` lists |
| Time to empty | Battery | min | macOS's own estimate, only while the Mac runs on battery |
| Time to full | Battery | min | macOS's own estimate, only while the battery charges |
| Battery cycles | Battery | cycles | `CycleCount` of the `AppleSmartBattery` registry entry |
| Battery health | Battery | % | `NominalChargeCapacity` as a percent of `DesignCapacity`, from the `BatteryData` dictionary of the same entry, or from the entry itself where macOS publishes them there |
| SSD SMART | Storage | °C | Composite temperature from the internal NVMe drive's SMART data, read through the public NVMe SMART plug-in; the drive reports whole kelvin, and the plugin subtracts 273.15. **SSD** in the same group is a different reading: the SMC's own sensor at the drive |

- Battery readings appear only when `IOPSCopyPowerSourcesInfo` lists a present internal battery, so a desktop Mac has none.
- A key on **Time to empty** or **Time to full** keeps its name and shows **No estimate** while macOS is still working out the estimate, on the charger when the battery is full, and whenever the other of the two applies. The number shows as soon as macOS has one. No reading says whether the battery is charging.
- To be warned about a low battery, pick **Battery charge**, type the percent in **Warn at** and tick **Alert when the value drops to or below these numbers (for fans and free space)**. The tick box works for a battery too.
- Battery health is not the **Maximum Capacity** that macOS shows; Apple does not publish how that figure is calculated. On the measured M5 Pro, `system_profiler SPPowerDataType` reported Maximum Capacity 94 % while this reading said 88.3 %. That command also prints a condition, such as Normal. The interface the plugin reads (`IOPSCopyPowerSourcesInfo`) gives none on macOS 27, so the plugin shows no condition.
- Only a drive marked internal is read. External drives get no reading. A Mac with two internal NVMe drives that report SMART gets no drive reading, because one reading cannot name two drives. The drive's model and serial number are not read into a reading.
- The health source opens the drive's SMART connection for each read and closes it again. It is asked at most every 1.5 seconds: every second read at the 1 second default, and every read at 2 seconds or longer.
- Its readings expire 15 seconds after their own acquisition time, like every other reading; at 1.5 seconds apart they are replaced long before that.

### Reading identity

A saved reading is stored by its identity, never by its label or position in the list.

- A system counter's identity is its name, for example `mac:v1:system:cpu-total`. It is the same on every Mac, so a saved CPU usage selection works on another Mac.
- A battery or drive health reading's identity is its name and a meaning revision, for example `mac:v1:health:battery-cycles:count.v1`. It is the same on every Mac.
- A computed reading's identity is the Mac model, its name and a meaning revision, for example `mac:v1:computed:Mac17%2C9:cpu-average:temp.v1`.
- An SMC reading's identity is the Mac model, the four key bytes and a meaning revision, for example `mac:v1:smc:Mac17%2C9:54423154:temp.v1` for the battery temperature on a Mac17,9. A selection saved on one model shows **Sensor missing** on another model, and the settings panel names the Mac model it was saved on. The plugin does not move it to a reading with a similar name.

Labels, groups, list order and the plugin build are not part of the identity, so renaming a reading or moving it to another group in a later version cannot point a saved key at a different sensor. Version 1.2 renamed many readings and moved some to other groups; the 89 readings the measured Mac17,9 showed in 1.0.2 keep their identities (`test/mac/reading-names.test.ts`). Two rows that produce the same identity are both withheld. A row whose key bytes are not four printable characters, or whose model name cannot be encoded, is withheld.

The settings panel's picker shows the readings of the latest read, grouped as CPU, GPU, Memory, Storage, Network, Battery, Fans and System. Inside a group it lists system counters first, then computed readings, then SMC readings in the table's order, then battery and drive health, so numbered rows read 1, 2, 3. The list updates on its own when a source adds or removes readings; that update does not start an extra read. Calculated readings you define follow under **Calculated (plugin)**.

## Calculated readings

**Advanced → Calculated readings**, marked **All keys and dials**, adds a reading the plugin works out from other readings: a sum, average, lowest or highest of 2 to 8 readings, or a difference (A - B) or ratio (A / B, optionally as a percentage of B) of two. It is listed under **Calculated (plugin)** in every reading picker and can be used on keys, dials, rotation sets and detail lists like any other reading. These are yours to define. They are separate from the [computed readings](#computed-readings) above, such as CPU average and Fan average, which the plugin offers on its own where their inputs exist.

- **New calculated reading** opens a draft: an **Operation** (**Sum**, **Average**, **Lowest**, **Highest**, **Difference (A - B)** or **Ratio (A / B)**), the **Readings** (**Add a reading**) and an optional label. The lines under it show what the plugin would publish (value, unit, the expression with every input named) before you press **Save**. Editing the draft and **Cancel** write nothing.
- All inputs need one unit (°C and °F, and data sizes or rates of one kind, convert). Temperatures, voltages, fan speeds and percentages can be averaged, compared or subtracted but not summed. A difference of two temperatures is shown in Δ°C (Δ°F with **°F** on), converted by 1.8 with no offset.
- A calculated reading made only from RAM and swap readings counts in steps of 1024, like **RAM used**. One that also takes a disk reading counts in steps of 1000, as disks do. **Data units** on **Binary** counts both in steps of 1024.
- Without a label the plugin names the reading after its inputs. A sum of reported powers is what those sensors report, not what this Mac draws from the wall, so a label on a sum of powers cannot name wall, system, total, PSU or outlet power; the generated label is used instead.
- A calculated reading can use a calculated reading listed above it, up to 3 levels deep. Counting one reading twice (directly or through a nested sum) is refused. At most 32 calculated readings can be stored.
- When an input is missing, has no value, changed unit, or a ratio divides by zero, the calculated reading has no value and the list says why; it never shows 0 in its place. Its key shows **No value now** when its inputs are only waiting for a value, and **Sensor missing** otherwise. It is as fresh as its inputs: recalculating is not new data.
- A calculated reading has no MIN, MAX or AVG on a key: **Value shown** and a press show **N/A** for them. A dial keeps its own session statistics for it, as for any reading. A changed definition (operation, inputs) starts a new dial session and a new trend line; a label change does not.
- **Delete** asks for a second press (*Press again to delete*), and is refused while another calculated reading uses the one you delete. A key showing a deleted calculated reading shows **Sensor missing**.
- A detail filter matches a calculated reading as `Calculated (plugin)` followed by its label, so a saved filter of `*` lists them too once any are defined.

Saving re-reads the shared settings, refuses the change if the list changed elsewhere since it was shown, and writes only that row. The definitions are kept in the shared settings as `calculatedReadings`; editing them by hand is not needed. Mac Sensors 1.0.2.0 and earlier do not offer calculated readings.

## How a read works

One reader serves every Sensor Reading key (including the Back tile), Sensor Dial and detail tile on every connected deck. It starts when the first of them appears and stops 2 seconds after the last one disappears, unless one appears again within those 2 seconds. The plugin log says, for example, `Started (1000 ms interval)` and `Stopped (no visible actions)`. Sensor Control keys do not keep it running. See [When reading starts and stops](#when-reading-starts-and-stops).

Each read asks the system counters and the SMC, and asks the health source when at least 1.5 seconds have passed since it was last asked. Each source runs its hardware calls on its own background slot, so a slow SMC or drive read never blocks the system counters. If a source's previous read has not returned yet, it is not asked again until it has.

Every reading carries its own acquisition time, taken when its read started, not when the answer arrived. A late answer therefore cannot make an older value look newer.

### One redraw per read

When a key or dial shows readings from more than one source, the sources that answer first wait for the rest of the read, so the face changes once for that read instead of several times:

- The wait lasts at most 100 ms. If a source has not answered by then, the readings already in appear and the late source's follow when they arrive.
- After eight reads in a row in which the last source answered within 50 ms of the first, the plugin stops applying the 100 ms limit.
- On the next slow read it waits once for the last source, for up to one **Read every** interval, then applies the 100 ms limit again until there are eight fast reads in a row.
- The 100 ms limit always applies while keys and dials show a status screen, for example **Reading sensors** or **No sensor data**, so a slow source never holds a recovery back.
- The count of fast reads starts over when reading starts and when **Read every** changes. A page change inside the 2 seconds keeps it. A **Read every** change also shows any readings still waiting at once.

Waiting changes only when the face is drawn. It never changes a reading's acquisition time, and each read still adds one sparkline point and one dial observation.

In a traced run of an earlier 1.0.1 candidate, measured as a development copy in the Stream Deck app on the M5 Pro at 1 second, the two sources of a read answered a median 11.5 ms apart and at most 40.2 ms apart ([PERF.md](https://github.com/slawrensen/mac-sensors-streamdeck/blob/main/PERF.md)). In a separate terminal benchmark of the native reader, two windows of 1,000 reads at 1 second, the SMC part of a read had a median of 11.52 ms and 11.10 ms; the slowest read, 66.39 ms, was in the first window (PERF.md, `scripts/bench-native.mjs`). How long SMC reads take on an Intel Mac is unknown; a source that answers more than 100 ms after the first can change the face twice in one read.

### Counter rebaseline

The first system counter read after reading starts only sets the starting point for CPU usage and the rates. About a quarter second later the plugin reads the system counters once more, so those readings appear without waiting a full **Read every** interval:

- The extra read starts 250 ms after the first read started, and never sooner than 200 ms after the first read finished. The kernel counts processor time in 10 ms ticks, so 200 ms covers about twenty.
- It happens once each time reading starts: when a key, dial or detail tile appears and none was visible for the last 2 seconds, for example the first one after the plugin starts, or a page you return to after that long. A page change, opening sensor details or pressing Back inside the 2 seconds keeps the baseline, so CPU usage and the rates carry on without this read.
- If the regular read is due first, as at **Read every** 250 ms, the regular read takes its place.
- A regular read that starts within 200 ms after the extra read started reads only the SMC, so CPU usage and the rates are never computed over a gap of only a few milliseconds.

Until the extra read, a key that shows only CPU usage or a rate shows **Reading sensors**. In an earlier 1.0.1 release candidate, measured as a development copy in the Stream Deck app on the M5 Pro, CPU usage showed a value a median 253.6 ms after a key appeared, over 40 appearances (PERF.md, 2026-10-16 actual-app entry). That candidate had no 2 second hold, so each of those appearances started reading.

**Check again** in a settings panel reads at once, so CPU usage and rates from that read cover the time since the read before it, at least 0.2 seconds. When the last system read is newer than that, **Check again** reads the SMC, and battery and drive health when they are due; the system readings keep their values until the next read.

## Read every

**Read every** sets how often the plugin reads the system counters and the SMC; the health source is read at most every 1.5 seconds. It is under **Advanced**, **Connection**, marked **All keys and dials**, in both the Sensor Reading and Sensor Dial panels. It is one setting for the whole plugin, not one per key.

**Connection** also states that the plugin reads available sensors on this Mac and does not change hardware settings, that available readings depend on this Mac and macOS version, and that a saved reading stays selected when it is unavailable. It also holds **Sensor setup**, three first steps (see [Status screens](status-screens.html#in-the-settings-panel)).

| Option | Notes |
| --- | --- |
| 250 ms | Shortest. Uses the most processor time |
| 500 ms | |
| 1 second | Default |
| 2 seconds | |
| 5 seconds | Longest. Inside the 15-second reading lifetime |

The Connection summary shows the effective value, for example "Mac sensors · read every 1 s".

- One read serves every key, dial and detail tile, so this is the plugin's total read rate. Adding keys does not add reads.
- Changing it clears the sparkline history of every key and dial. It keeps every reading's MIN, MAX and AVG and every dial's session statistics. The plugin log records each change, for example `Read interval set to 500 ms`.
- A blank or non-numeric stored value means 1 second. A stored number outside the range is read as the nearest end, so a value above 5 seconds, for example from a configuration document, runs at 5 seconds, and one below 250 ms runs at 250 ms. A number inside the range that the menu does not offer, such as 1500, is used as stored. The stored setting itself is never rewritten.
- Each read asks the system counters and the SMC for new measurements. How often the SMC itself refreshes a key is unknown, so an SMC value can repeat between reads.

Shorter intervals use more processor time. As a development copy in the Stream Deck app on the M5 Pro with 32 single-reading keys, the published 1.0.1.0 used 0.704% of one core at 1 second over 24 hours, and an earlier 1.0.1 candidate used 0.668% at 1 second and 2.478% at 250 ms (PERF.md). An earlier 1.0.1 release candidate in the repository mock host (`scripts/lib/mock-host.mjs`) with six actions used 18 to 19 ms of plugin CPU time per second at 250 ms, about 5 ms at 1 second and about 1 ms at 5 seconds; the app's own drawing cost is not included (PERF.md).

## When reading starts and stops

The plugin reads sensors while at least one Sensor Reading key (the Back tile of a detail page included), Sensor Dial or detail tile is visible on any deck. Sensor Control keys do not count.

- **Reading starts** when one of them appears while reading is stopped: the first time after the plugin starts, or after none has been visible for 2 seconds. Keys show **Reading sensors** until the first read returns, CPU usage and the transfer rates follow about a quarter second later ([Counter rebaseline](#counter-rebaseline)), and the plugin log says `Started (… ms interval)`.
- **When the last one disappears**, the plugin makes no new regular reads but keeps the reading for 2 seconds. The Stream Deck app removes the old page's actions before it shows the new page's, so changing pages, opening sensor details and pressing Back leave a moment with nothing visible. If one appears again within the 2 seconds, the same reading continues. Key MIN, MAX and AVG, sparklines, the counter baseline, the count of fast reads and dial sessions are kept. Keys show readings at once instead of **Reading sensors**, CPU usage and the rates do not wait for a new pair, and the log shows no new `Started` line. The next read comes on the next **Read every** tick.
- **Reading stops** 2 seconds after the last one disappeared, if none has appeared since. The plugin closes its reader, clears every sparkline, ends every reading's MIN, MAX and AVG, and logs `Stopped (no visible actions)`. The next appearance starts reading as above, and a dial that returns then shows `stats reset: data gap` once.

The 2 seconds is fixed. This behavior comes from the code and its software tests; how long a page change takes on a physical deck has not been measured.

## Freshness and local history

Each reading expires 15 seconds after its own acquisition time and is then removed, at that moment rather than at the next read. Ages are measured on a clock that keeps counting while the Mac sleeps, so changing the system clock cannot extend a reading's life. With **Read every** at most 5 seconds, a source that keeps answering replaces its readings long before they expire.

- A read that fails removes that source's readings at once, and the readings computed from it. The other sources keep serving. One exception: SMC readings wait for the first successful system counter read, which carries the font check. Until then keys show **Source error**, or **Source busy** if a read is still out after 15 seconds.
- A row that is invalid, out of range, not a finite number or duplicated is withheld.
- The plugin never draws an expired or failed reading as live. It never holds an old value on screen: a reading is current or it has none.
- An absent reading shows **Sensor missing** on its key or **Sensor missing** / **waiting** on its dial (see [Status screens](status-screens.html#key-screens)). That covers a reading this Mac does not have, a sensor of another Mac model, a deleted calculated reading and a failed read.
- A reading this Mac has, with nothing usable to show, keeps its name and shows **No value now** or **No estimate** ([Status screens](status-screens.html#a-reading-with-no-value-right-now)). That covers an SMC sensor that was read and withheld, such as a parked core or **System total** at 0 W; **Time to empty** and **Time to full** without an estimate; **GPU usage** that has only read 0 since the plugin started; a core with no tick between two reads; and a computed or calculated reading that waits only for readings like these.
- An unchanged value can be a genuine new measurement. A hardware register that stopped changing internally cannot be told apart from a steady one by reading it.
- Nothing is shown before the first successful read: keys and dials show **Reading sensors** until then.

Sparklines on **Recent samples** add one point for each new acquisition, not for each redraw, and keep up to 36 points spaced by reads, not by time. A sparkline starts again when its reading is absent or not a finite number, when the reading's unit or type changes, when keys show a status screen, when **Read every** changes, and when reading stops, 2 seconds after the last Sensor Reading key, Sensor Dial or detail tile disappears. Returning to a page after none was visible anywhere for 2 seconds therefore starts its sparklines over. A page change, opening sensor details or pressing Back inside the 2 seconds keeps every sparkline, and while one stays visible, a hidden key's sparkline keeps filling.

The history behind a 1, 5 or 15 minute [Time window](sensor-reading.html#time-window), on a key, a two-row dial or a [strip display](strip-display.html#time-windows), is kept apart from those 36 points. It is not cleared when reading stops or **Read every** changes; its line breaks where a reading was missing, across a sleep, and across a pause in reading longer than three **Read every** intervals (at least 5 seconds). It is kept for 16 minutes after the last key, dial or strip showing it leaves the screen, and cleared when the plugin restarts.

Each reading's MIN, MAX and AVG take one sample from each accepted read of it. A reading that is withheld, removed by a failed read or expired, or whose unit or type changes, starts its statistics over at its next accepted read (**SSD SMART** first keeps its last value for up to 15 seconds while another app is reading the drive), and every reading starts over when reading stops, 2 seconds after the last Sensor Reading key, Sensor Dial or detail tile disappears. A **Read every** change keeps them, and so does a page change inside those 2 seconds. See [Value shown](sensor-reading.html#value-shown-stat-mode).

Dial minimum, maximum and average are local session statistics from new observations; a redraw of the same observation does not count again. See [Sensor Dial](sensor-dial.html).

## Sleep and wake

This section follows the code and its software tests; sleep and wake on a Mac with a deck attached have not been checked yet.

- **After a sleep longer than 15 seconds**, keys and dials show **Reading sensors** / **please wait** until the first read made after the wake returns. You do not have to press anything. Every reading taken before the sleep is past its limit by then, so none is shown, and every reading's MIN, MAX and AVG start over. System readings return at most 100 ms after their read completes, even when the SMC read is slow. Until the plugin finds the readings expired, the deck can still show the face drawn before the sleep; how long that lasts on a physical deck is unknown.
- **No sensor data** / **copy report** appears after a wake only when every source has answered without a reading, or when 15 seconds have passed since the plugin found the readings expired and none has arrived.
- **After any sleep**, the first system counter read detects the sleep and leaves out the CPU usage readings and the rates for that read, so they show **Reading sensors** and return one **Read every** interval later, with their MIN, MAX and AVG started over. No extra rebaseline read is made.
- **After a sleep shorter than 15 seconds**, readings taken before the sleep stay current until their own 15 seconds run out or the next read replaces them. A reading other than CPU usage and the rates that is read again before its 15 seconds run out keeps its MIN, MAX and AVG.

If a screen stays after waking, see [Keys show Reading sensors](troubleshooting.html#keys-show-reading-sensors) or [Keys show No sensor data](troubleshooting.html#keys-show-no-sensor-data).

## Where to go next

- [Status screens](status-screens.html) lists every screen these sources can produce and what the settings panel says.
- [Troubleshooting](troubleshooting.html) has the repair path for each screen, the plugin log and the support report.
- [Hardware compatibility](hardware.html) records which Mac and deck combinations were measured.
