# Native reader validation

The addon reads hardware through three sources: public system counters, SMC, and battery and drive health. Its only SMC transport accepts commands 5, 8 and 9, checks the exact returned structure length and firmware status, and validates the type, size and value before publishing a reading. It exposes no hardware setter, fan control, address or resource handle to JavaScript.

Build with `npm run build:native`. The build pins Node 24.13.1 headers, Node-API 8, warnings as errors and macOS 13.5. It creates separate arm64 and x86_64 production, test and wrong-protocol artifacts. `binding.gyp` describes the same source and deployment floor for development tools; release artifacts come from the checked build script, including deterministic UUID assignment and signing.

Run `npm run test:native` with the app's Node runtime and with an x86_64 Node runtime under Rosetta. Run `npm run test:mac` for provider, identity, freshness and rendering seams. `node scripts/validate-native.mjs` independently inspects both Mach-O metadata sections and signatures, rejecting test builds even when renamed. `node scripts/abi-check.mjs` loads and reads the same prebuilt bytes under its calling runtime. No rebuild occurs in the ABI check.

The test backend exists only in separate test artifacts. It exercises the read-command allowlist before transport, signed/fractional/zero/nonfinite decoding, transport/firmware/length failures, network counter aggregation across a 4 GiB boundary with unchanged interface eligibility, opaque receiver checks, queued/running close, bounded work across replacement sessions, delayed optional work, environment teardown,10,000 reads and2,000 open/close cycles. The resource bounds are 64 MiB final RSS growth and at most 2 additional file descriptors after warmup and garbage collection. This is a bounded regression test, not proof against every possible kernel stall.

Acquisition ages use the start of the actual read. Public counter batches use their earliest acquisition boundary, so a delayed later call cannot make earlier values look new. Only completed, successful reads become observations.

Each source owns one asynchronous work slot across all sessions in the Node environment. A queued job can be cancelled; a running kernel call cannot. Jobs retain their session and native resources until completion. An asynchronous environment cleanup hook suppresses JavaScript delivery and waits for actual completion before releasing its reference. See the [Node-API lifetime documentation](https://nodejs.org/api/n-api.html#finalization-on-the-exit-of-the-nodejs-environment).

`node scripts/bench-native.mjs <output directory>` records 1,000 steady-state acquisitions at 1 second and then 1,000 at 250 ms. Cold discovery is recorded separately. The gate is p99 total acquisition time at or below 25 ms, with no source-level errors and a median at or below 25 ms. With `--control <file.node>`, the shipped reader for the same architecture, the candidate and the control read in turn, 1,000 acquisitions each per interval, each tick 3 ms later than the interval so both readers meet every phase of another app's periodic SMC load. A candidate p99 over 25 ms then passes only when the control's p99 in the same run is over 25 ms too and the candidate's is at most 1.25 times the control's; a control within budget leaves the absolute gate in force. An external process sampler supplies CPU, memory and thread evidence. Run the benchmark on both physical architectures; Rosetta is additional ABI evidence and never substitutes for the Intel host.

## Catalog and exclusions

The bounded table lists 311 rows of at most 384; one Mac is asked for at most 110. Rows apply to every Mac, to every Apple silicon Mac, to one chip family (M1 to M6 and A18 Pro, chosen by the exact CPU brand string, with the measured model keeping its family when a translated process reads another name), or to the one measured model, Mac17,9 with t6050. Chip family rows come from the pinned Stats table, corrected where published key dumps of a chip contradict it (see Native 1.2.0 below), and are measured only on that model; on any other Mac they accept 10 to 120 °C, and the measured model keeps -50 to 150. The test build reads every family's rows through a scripted SMC transport that answers as that Mac would; no SMC other than the measured one has been read. An unknown CPU name, a virtual machine and an Intel Mac keep the common rows. Readings identify the exact model, four key bytes and a semantic revision. Display labels and build identifiers are not part of measurement identity. Selected names/key associations are documented in provenance.json and NOTICE.md.

On the development M5 Pro, the initial native provider observed 38 SMC readings and 14 public/derived readings. That is one host observation, not a promise that another Mac offers the same catalog. The public readings are CPU activity, named VM page counts, swap use, startup-volume space and aggregate network/storage rates. Network rates sum each eligible interface's 64-bit byte counters from the IFMIB interface table (if_data64); the getifaddrs if_data counters are 32-bit and wrap every 4 GiB. The first sample, counter resets, membership changes and a detected sleep gap withhold derived rates until a new baseline exists. Memory fields are the named Mach counters; RAM used and RAM usage are worked out from them as described under Native 1.2.0.

The discovery probe enumerated 3,573 SMC metadata keys. It attempted 530 numeric-prefix reads, 486 of which were finite; 38 of those appear in the initial production sample. The remaining 448 finite values have no qualified meaning/type assignment in this bounded release table; 44 probe reads failed or had no finite value; 3,043 entries were metadata only. No opaque or control field is offered merely because its bytes can be decoded. The private qualification ledger records an individual disposition for every discovered key.

All 76 HID temperature registrations are excluded: duplicate Product/Location identities and invalid values were observed. They do not prove 76 physical sensors, and ordinal suffixes would create unstable identities. The 11,391 IOReport channel entries were metadata, not qualified clock or power observations. CPU/GPU clocks and unqualified per-chip power channels therefore remain unavailable. GPU usage is read from the one accelerator's registry property since native 1.2.0; a Mac with none or several gets no row, and a value that has only ever been 0 is withheld. Other sensor categories remain available when these optional sources are absent.

The fixed setup images contain rendered text, not font binaries. Tahoma presence is checked by exact PostScript name with automatic font activation disabled. If the font is missing, ordinary measurement faces are withheld. No font or Qt framework is included in the package.

## Battery and drive health source

The `health` source uses public SDK interfaces only. `IOPSCopyPowerSourcesInfo` decides whether a present internal battery exists; without one there are no battery rows. `AppleSmartBattery` gives `CycleCount` (`kIOPMPSCycleCountKey` in IOPM.h) and battery health as `NominalChargeCapacity` in percent of `DesignCapacity`, read from the `BatteryData` dictionary, where macOS 27.0.1 keeps both, or from the entry itself. The internal NVMe drive's composite temperature comes from the NVMeSMARTLib plug-in declared in `IOKit/storage/nvme/NVMeSMARTLibExternal.h`: the `IOBlockStorageDevice` with `NVMe SMART Capable` and a `Protocol Characteristics` location of `Internal` (matching the property alone walks the whole registry, 2 to 4 ms), `IOCreatePlugInInterfaceForService`, `QueryInterface` and `SMARTReadData`, then kelvin minus 273.15. The user client is opened and closed for every read, and no handle is kept. A Mac with two internal SMART drives gets an invalid row instead of a value. Nothing is written, and no IOHID event or IOReport API is used. Unknown: whether Intel and T2 Macs publish `NVMe SMART Capable` on a block storage device, and the battery fields before macOS 27; where they do not, that reading is absent, never guessed.

Before building on SMART, a standalone read-only C program over the same public calls ran as uid 501 without sudo on the development M5 Pro (macOS 27.0.1): one internal `IOEmbeddedNVMeBlockDevice`, plug-in creation 2.46 ms the first time, `SMARTReadData` 0.12 to 0.20 ms, and open, read and close 0.19 ms on average over 20 cycles, temperature 309 K. The same run showed that this macOS publishes no `BatteryHealth` or `BatteryHealthCondition` in the IOPowerSources dictionary, so no condition text is offered. The battery health percent is not the Maximum Capacity that macOS shows (96 % against 92.1 % on that Mac); Apple does not publish that method.

`node scripts/bench-native.mjs` with native 1.1.0 (sourceId 86e3c77a) reads all three sources on every sample, more often than the provider asks health. At 1 second, 1,000 reads took p50 13.57 ms and p99 16.23 ms in total (health p50 1.90 ms, p99 4.27 ms), with 51 SMC, 9 public and 3 health rows valid in every sample and no errors. At 250 ms the total p99 was 40.85 ms and the run did not pass: all 112 samples over 25 ms fell on every eighth sample, 2 seconds apart, where the SMC read took up to 43.83 ms while health took at most 5.54 ms. TG Pro, Stats and the installed Mac Sensors held their own SMC connections on that Mac, and in one of two runs of 240 SMC-only reads at 250 ms, with no health read, 30 reads over 25 ms fell on the same 2-second beat, so the slow reads are SMC contention outside this source.

The read name `health` did not need protocol 2. The exported functions, the session methods and the packet fields are unchanged, and the loader refuses a native reader whose version or sourceId differs from the plugin's contract, so JavaScript and native always ship as one pair and neither can meet a peer without the new name. The native version is 1.1.0 for the added source.

## Native 1.2.0

Protocol 1 still: the exported functions, the session methods and the packet fields are unchanged. The new readings are rows of the existing `public` and `health` sources, and the loader pairs JavaScript and native by sourceId, so neither meets a peer without them. The native version is 1.2.0.

Chip tables. Each change rests on public key dumps and load runs (iSMC reports and run files, listed by hash in provenance.json), Stats issues, or both. None was measured on such a Mac here; every chip family row is still source evidence, not a measurement.

| Chip | Change | Evidence |
| --- | --- | --- |
| M4 Pro, M4 Max | A core row that reads exactly 40.0 °C is withheld. Ten keys of the second bank are CPU sensor 1 to 10. Tp0V, Te09 and Te0H are base M4 rows only. | In the M4 Pro and Max reports one bank reads exactly 40.0 (bytes 00 00 20 42) or below 10 while the other is live; iSMC's smc.go names 40.0 GatedTempCelsius; Stats issue 3271 (Mac16,8). No M4 Pro or Max report has the three keys. |
| M3 | Base: Tp01 to Tp0b as CPU sensor 1 to 8 and Tg0D to Tg0v as GPU 1 to 6. Pro, Max, Ultra: twelve Tp keys as CPU sensor 1 to 12. Tf04 to Tf4E, once Perf core 1 to 12, are SoC sensor 1 to 12 in System on Max and Ultra. On Pro only Tf24, Tf28, Tf29 are GPU rows. Te0P is no base row. | report-m3 and the M3 Pro reports have none of Tf04 to Tf4E; on M3 Max they lag the Tp keys under core load (Tp0b +21.6 °C, Tf04 +14.7). On M3 Pro Tf14 to Tf1A stayed flat under GPU load while Tf24 rose 8.4 °C. Te0P reads a fixed 6 °C above Te05 on the base chip. No M3 Ultra dump is public. |
| M1 | The 18 older rows are M1 Pro, Max and Ultra rows. The base M1 reads Tp2a to Tp9a, Te0a and Te3a as CPU sensor 1 to 9, and has no GPU or RAM temperature row. | report-m1 (MacBookPro17,1) has none of the 18 keys; the M1 Pro, Max and Ultra reports have 14 to 18. MacBook Air, Mac mini and iMac with M1 are not confirmed. |
| M2 | Tp1h, Tp1t, Tp1p, Tp1l are Perf zone 1 to 4 on Pro, Max and Ultra. Te05 is Eff zone 1 on every M2. | The four keys read at performance core level and park below 10 °C in turn with the Tp0 keys (report-m2-pro and -pro-2); the base report has none of them. Te05 answers in all four M2 reports. |
| M5 | The base M5 lists the 11 CPU sensor keys its two reports have, renumbered 1 to 11, and Te04, Te08, Te0C, Te0R as Eff zone 1 to 4. M5 Ultra keeps all 18. | report-m5 and report-m5-2. No M5 Ultra dump is public. |
| M6 | Tp0j and Tp09 are Super core 1 and 2, Tp0g and Tp07 Super zone 1 and 2. Te07 to Te09 are Eff zone 1 to 3. Te0c, Te0h, Te0i are SoC sensor 1 to 3 in System. | Stats issue 3668, second run (one CPU loaded at a time) and iSMC m6-run: Te0c, Te0h, Te0i moved 0.0 to 0.1 °C under efficiency load. Two base M6 Mac minis; M6 Pro and Max are not measured. |

System total (PSTR) at exactly 0 W is withheld on every Mac, and DC in power (PDTR) at exactly 0 W only in the same read as such a System total: both owners of a Mac17,15 in Stats issue 3759 read 0.0 on both keys under 15 to 480 W of load. A MacBook on battery keeps its true 0 W of DC input. DC in rail (PD0R) is its own Apple silicon row and never stands in for either. This Mac17,9 does not have PD0R.

Memory. The reader asks `host_statistics64` for `HOST_VM_INFO64_REV1_COUNT`, the revision that holds every field it reads, and accepts that count or more. Asking for the build SDK's `HOST_VM_INFO64_COUNT` and demanding it back lost the five RAM rows on every macOS whose kernel knows fewer revisions than the SDK (38 integers on macOS 13 to 15, 40 on 26.0, against 62 in the 26.5 SDK and 104 in the 27 SDK). RAM used is App Memory (internal less purgeable pages), Wired and Compressed; RAM usage is that as a percent of `hw.memsize`. On Mac17,9 with macOS 27.2 each of the three parts equalled Activity Monitor's figure to 0.02 GB in the same second (App Memory 17.25, Wired 11.59, Compressed 21.60 GB), while Activity Monitor's own Memory Used line read 1.1 to 1.8 GB above the sum of its three parts in four of five looks and 0.35 GB below it in one; what it adds is unknown. RAM pressure is `kern.memorystatus_vm_pressure_level`: 1 normal, 2 warning, 4 critical, the values dispatch/source.h names; the sysctl is in the kernel source and in no SDK header, and any other answer is withheld. Swap used was already read from `vm.swapusage`.

GPU usage is `Device Utilization %` in the `PerformanceStatistics` of the one `IOAccelerator` that reports it. On Mac17,9 the figure covers the time since the property was last read by anyone: eleven of twelve reads 1 s apart gave 80 to 94 % under a steady load, and a second read right after each gave 0 in ten of twelve. Another app that polls the same property therefore shortens this reader's window, and this reader shortens theirs. The provider withholds the reading until it has once been above 0, because the Mac Studio M5 Ultra reports 0 at full load (Stats issue 3812).

Storage rates skip a block storage driver whose Physical Interconnect Location is File or RAM: a disk image's bytes are counted again by the drive under its file. On Mac17,9 with five mounted simulator images the reader's read total equalled the internal drive's counter alone (663,489,699,840 bytes) where the seven drivers summed to 726,198,692,864.

Battery. Battery charge is Current Capacity as a percent of Max Capacity from the IOPowerSources description the health source already fetched. Time to empty is a reading only on battery power and Time to full only while charging, each only when macOS states a time of 0 or more (-1 means it is still working the estimate out). Checked against `pmset -g batt` on Mac17,9: 31 % against 31 %, and no time reading while pmset said "charging; (no estimate)". No charging state reading: the row model is numeric, and Time to full is present exactly while the battery charges with an estimate.

Cost on Mac17,9, 200 warm reads 5 ms apart, twice each: the `public` source took a median of 0.63 and 0.69 ms against 0.54 and 0.46 ms for 1.1.0, p99 2.0 to 2.1 ms against 2.7 to 2.9 ms. The `health` source took a median of 0.61 ms over 15 back-to-back reads.

`node scripts/bench-native.mjs --control` with native 1.2.0 (sourceId f59a90f2) against the 1.1.0 reader (sourceId 648dc35d) ran on 2026-12-23 while other work loaded the Mac (load average 12 to 51), so both readers were over the 25 ms p99 budget and the verdict at both intervals was "pass under outside load". At 1 second, 1,000 reads each: total p50 12.37 ms against 12.35 ms for 1.1.0, p99 113.3 against 112.0 ms; `public` p50 0.65 against 0.46 ms; `health` p50 0.86 ms; no source errors, with 13 public, 68 SMC and 4 or 5 health rows valid in every sample. At 250 ms: total p50 12.04 against 11.89 ms, p99 56.0 against 64.1 ms; `public` p50 0.62 against 0.44 ms. One of those 1,000 samples had 3 valid health rows; in 6,000 further health reads 3 ms apart, one SSD SMART read failed to open its user client (kIOReturnNoResources) and every other row answered every time. An unloaded run is still to do.

The x86_64 reader was built and signed; it was not run, because no x86_64 Node runtime is on this Mac.

## Host conditions still requiring direct evidence

| Condition | Required evidence |
| --- | --- |
| Physical Intel Mac | Native and provider live tests, ABI, 25 ms budget, installed app load and qualification on that host |
| Sleep and wake | Real sleep/wake event, old values removed before redraw, source recovery and counter baseline reset |
| Deck gestures and reconnect | Installed exact package, action/encoder/touch traces and before/after acquisition evidence |
| Font missing and recovery | Deterministic tests first; optional controlled user-font fixture, never removing a system font |
| Addon replacement | Stop the owned plugin process, copy to a new inode and rename; do not overwrite a mapped Mach-O |
| Long soak | At least 24 elapsed hours, exact hashes, external resource samples and actual event ledger |
| Device rendering | App renderer census matched to a physical-device photograph |

CI and simulated-host tests cannot close these physical evidence rows. A load failure does not by itself prove a signing, security-software or permission cause.

## Current host-condition record

Development host: Mac17,9, Apple M5 Pro, 64 GB, 18 logical CPUs, macOS 27.0.1 build 26A434. App 7.5.0.22885 is universal; the app's selected Node runtime is 24.13.1. The measured connected surface is Virtual Stream Deck, 8 by 4; no physical Elgato USB device was attached. Physical firmware and dial rows therefore remain unexecuted. Runtime paths use the app's NodeJS directory under Application Support; no user name or serial number is included here.

| Row | Condition | Current evidence/status |
| --- | --- | --- |
| 1 | Standard user, app running | Actual app/dev Virtual Stream Deck publishes 14 system and 38 SMC readings; physical keys/dials not executed |
| 2 | App restart | Not executed: original app predates the task; owner session required |
| 3 | Plugin kill / app quit | Owned plugin SIGKILL recovered in 2.28 s with fresh sources; original-app quit is owner-only |
| 4 | Sleep/resume at least 2 minutes | Not executed: owner wake required; continuous/awake clock observer prepared |
| 5 | Clamshell | Not executed: physical lid/wake action |
| 6 | Fast User Switching | Not executed: owner session |
| 7 | Screen Sharing | Not executed: owner settings/session |
| 8 | Sign out/in | Not executed: owner session |
| 9 | Replacement while loaded | Dev promotion refused; old native hash unchanged |
| 10 | Replacement after exit | Owned dev unlinked, stopped, replaced by rename and relinked with exact CI hashes |
| 11 | Browser package route | Safari quarantine retained on download; normal Finder/app install and upgrade; installed hashes verified |
| 12 | Marketplace DRM route | Not executed: submission and approval are owner-only |
| 13 | Low Power Mode, battery/AC | Not executed: owner controls; original settings recorded |
| 14 | Sustained CPU load | Six owned workers raised measured temperatures and both automatic fan readings; no actuator calls. Physical alert-color check remains owner-only |
| 15 | App hidden for hours | Ended early at the owner's request after 13 hidden/fresh samples; not a completed hours-long check |
| 16 | Second physical deck | Not executed: device attach/detach required |
| 17 | Detail profiles | Software archive/navigation tests and real-app isolated profile install/switch/restore; physical managed-detail route remains owner-only |
| 18 | Dial/control gestures | Software traces pass; physical gestures not executed |
| 19 | Fanless Mac | Not executed: no such host available in this session |
| 20 | Rosetta | x86_64 Node 20/22/24 live ABI passes on M5 Pro; whole-app Rosetta setting remains owner-only |
| 21 | Missing Tahoma | Deterministic production-path fallback/recovery tests pass; no system font was removed |
| 22 | Two-GPU Intel laptop | Not executed: physical Intel inventory is pending |
| 23 | Energy on battery | External CPU/wakeup metrics recorded on this host; battery-condition comparison not executed |
| 24 | OS point update during program | Not executed: no update performed during qualification |
| 25 | Offline notarized first load | Not applicable: Developer ID/notarization was not selected |

The 24.017-hour development-identity window completed on 2026-10-13 with 1,442 samples, a 0.280 MiB per 30 minutes RSS slope, no unexplained flags and no new diagnostic reports. See PERF.md for the full scope and retained owner-only events. The installed production UUID also returned live readings after the window.
