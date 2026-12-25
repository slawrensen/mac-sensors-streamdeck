#include "collectors.h"
#include "smc.h"
#include <CoreFoundation/CoreFoundation.h>
#include <CoreText/CoreText.h>
#include <IOKit/IOCFPlugIn.h>
#include <IOKit/ps/IOPowerSources.h>
#include <IOKit/ps/IOPSKeys.h>
#include <IOKit/pwr_mgt/IOPM.h>
#include <IOKit/storage/IOStorageProtocolCharacteristics.h>
#include <IOKit/storage/nvme/NVMeSMARTLibExternal.h>
#include <mach/mach.h>
#include <mach/mach_time.h>
#include <sys/sysctl.h>
#include <sys/mount.h>
#include <net/if.h>
#include <net/if_dl.h>
#include <net/if_mib.h>
#include <net/if_types.h>
#include <ifaddrs.h>
#include <errno.h>
#include <limits.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "catalog.inc"

_Static_assert(sizeof(HWMAC_CATALOG) / sizeof(HWMAC_CATALOG[0]) <= HWMAC_MAX_CATALOG, "catalog rows");
size_t hwmac_catalog_count(void) { return sizeof(HWMAC_CATALOG) / sizeof(HWMAC_CATALOG[0]); }
#if defined(HWMAC_TEST_BUILD) && HWMAC_TEST_BUILD
const sensor_spec *hwmac_catalog_row(size_t index) { return index < hwmac_catalog_count() ? &HWMAC_CATALOG[index] : NULL; }
#endif
/* Chip variant bits: the brand string is the family's brand alone, or the brand followed by one of these names. */
static unsigned brand_variant(const char *cpu, const char *brand) {
	size_t length = strlen(brand);
	if (strncmp(cpu, brand, length) != 0) return 0;
	const char *rest = cpu + length;
	return rest[0] == 0 ? 1u : strcmp(rest, " Pro") == 0 ? 2u : strcmp(rest, " Max") == 0 ? 4u : strcmp(rest, " Ultra") == 0 ? 8u : 0;
}
void hwmac_resolve_platform(source_packet *packet) {
	packet->family = 0; packet->model_table = 0; packet->variant = 0; packet->table[0] = 0; packet->model_measured = false;
	if (packet->apple_silicon != 1) return;
	/* A model table names its own family, so it keeps its table when the brand string is not the chip's (a translated process reads another).
	 * One model and chip can ship with fewer cores (Apple sells a 15-core M5 Pro in Mac17,9), so the table counts as measured only on the
	 * core layout it was measured on; on another its rows still apply, so saved keys keep working, but nothing treats it as measured. */
	for (size_t i = 0; i < sizeof(HWMAC_MODELS) / sizeof(HWMAC_MODELS[0]); i++) {
		if (strcmp(packet->model, HWMAC_MODELS[i].model) == 0 && strcmp(packet->chip, HWMAC_MODELS[i].chip) == 0) {
			packet->model_table = (unsigned)i + 1; packet->family = HWMAC_MODELS[i].family + 1; packet->variant = HWMAC_MODELS[i].variant;
			bool layout = packet->perf_levels == HWMAC_MODELS[i].levels;
			for (unsigned level = 0; layout && level < packet->perf_levels; level++) layout = packet->perf_cores[level] == HWMAC_MODELS[i].cores[level];
			packet->model_measured = layout; break;
		}
	}
	/* Otherwise the whole string must be a listed brand and variant: "Apple M1 (Virtual)" or a later chip matches none. */
	for (size_t i = 0; packet->family == 0 && i < sizeof(HWMAC_FAMILIES) / sizeof(HWMAC_FAMILIES[0]); i++) {
		unsigned variant = brand_variant(packet->cpu, HWMAC_FAMILIES[i].brand);
		if ((variant & HWMAC_FAMILIES[i].variants) != 0) { packet->family = (unsigned)i + 1; packet->variant = variant; }
	}
	if (packet->family != 0) snprintf(packet->table, sizeof(packet->table), "%s", HWMAC_FAMILIES[packet->family - 1].name);
}
bool hwmac_row_applies(const sensor_spec *spec, const source_packet *packet) {
	switch (spec->scope) {
		case 0: return true;
		case 1: return packet->apple_silicon == 1;
		case 2: return packet->family == spec->selector + 1 && (spec->variants == 0 || (spec->variants & packet->variant) != 0);
		case 3: return packet->model_table == spec->selector + 1;
		default: return false;
	}
}
static double tick_ms(uint64_t ticks) {
	mach_timebase_info_data_t base;
	if (mach_timebase_info(&base) != KERN_SUCCESS || base.denom == 0) return NAN;
	return (double)ticks * (double)base.numer / (double)base.denom / 1e6;
}
double hwmac_continuous_ms(void) { return tick_ms(mach_continuous_time()); }
double hwmac_awake_ms(void) { return tick_ms(mach_absolute_time()); }
static double wall_now(void) {
	struct timespec time;
	if (clock_gettime(CLOCK_REALTIME, &time) != 0) return NAN;
	return (double)time.tv_sec + (double)time.tv_nsec / 1e9;
}
static bool sys_number(const char *name, void *value, size_t size) {
	size_t length = size;
	return sysctlbyname(name, value, &length, NULL, 0) == 0 && length == size;
}
void hwmac_facts(source_packet *packet) {
	size_t length = sizeof(packet->model);
	if (sysctlbyname("hw.model", packet->model, &length, NULL, 0) != 0 || length == 0 || length > sizeof(packet->model)) packet->model[0] = 0;
	packet->model[sizeof(packet->model) - 1] = 0;
	int family = 0;
	packet->apple_silicon = sys_number("hw.optional.arm64", &family, sizeof(family)) ? (family == 1) : -1;
	int translated = 0; errno = 0;
	if (sys_number("sysctl.proc_translated", &translated, sizeof(translated))) packet->translated = translated == 1;
	else { packet->translated = -1; packet->translation_error = errno != 0 ? errno : EIO; }
	io_registry_entry_t entry = IORegistryEntryFromPath(kIOMainPortDefault, "IODeviceTree:/arm-io");
	if (entry != 0) {
		CFTypeRef property = IORegistryEntryCreateCFProperty(entry, CFSTR("device_type"), kCFAllocatorDefault, 0);
		if (property != NULL && CFGetTypeID(property) == CFDataGetTypeID()) {
			CFIndex count = CFDataGetLength((CFDataRef)property);
			if (count > 0 && count < (CFIndex)sizeof(packet->chip)) memcpy(packet->chip, CFDataGetBytePtr((CFDataRef)property), (size_t)count);
			char *suffix = strstr(packet->chip, "-io"); if (suffix != NULL) *suffix = 0;
		}
		if (property != NULL) CFRelease(property);
		IOObjectRelease(entry);
	}
	length = sizeof(packet->cpu);
	if (sysctlbyname("machdep.cpu.brand_string", packet->cpu, &length, NULL, 0) != 0 || length == 0 || length > sizeof(packet->cpu)) packet->cpu[0] = 0;
	packet->cpu[sizeof(packet->cpu) - 1] = 0;
	/* Every level or none: a layout with a level missing matches no measured model. */
	int levels = 0; packet->perf_levels = 0;
	if (sys_number("hw.nperflevels", &levels, sizeof(levels)) && levels > 0 && levels <= HWMAC_MAX_PERF_LEVELS) {
		unsigned read = 0;
		for (int level = 0; level < levels; level++) {
			char name[40]; int cores = 0; snprintf(name, sizeof(name), "hw.perflevel%d.physicalcpu", level);
			if (!sys_number(name, &cores, sizeof(cores)) || cores <= 0) break;
			packet->perf_cores[level] = (unsigned)cores; read++;
		}
		if (read == (unsigned)levels) packet->perf_levels = read;
	}
	hwmac_resolve_platform(packet);
}
static const char *unit_for(const char *kind) {
	if (strcmp(kind, "temperature") == 0) return "°C";
	if (strcmp(kind, "fan") == 0) return "RPM";
	if (strcmp(kind, "voltage") == 0) return "V";
	if (strcmp(kind, "current") == 0) return "A";
	if (strcmp(kind, "power") == 0) return "W";
	return "B";
}
static sensor_row *new_row(source_packet *packet, const char *key, const char *label, const char *group, const char *kind, const char *unit) {
	if (packet->count >= HWMAC_MAX_ROWS) return NULL;
	sensor_row *row = &packet->rows[packet->count++];
	snprintf(row->key, sizeof(row->key), "%s", key);
	snprintf(row->label, sizeof(row->label), "%s", label);
	snprintf(row->group, sizeof(row->group), "%s", group);
	snprintf(row->kind, sizeof(row->kind), "%s", kind);
	snprintf(row->unit, sizeof(row->unit), "%s", unit);
	row->value = NAN;
	return row;
}
static void observed(sensor_row *row, double value) {
	if (row == NULL) return;
	row->continuous_ms = hwmac_continuous_ms(); row->wall_seconds = wall_now();
	row->valid = isfinite(value) && isfinite(row->continuous_ms) && isfinite(row->wall_seconds);
	row->value = row->valid ? value : NAN;
}
/* A row read by one API call is as old as the start of that call. */
static void observed_at(sensor_row *row, double value, double acquired, double acquired_wall) {
	observed(row, value);
	if (row->valid) { row->continuous_ms = acquired; row->wall_seconds = acquired_wall; row->valid = isfinite(acquired) && isfinite(acquired_wall); }
	if (!row->valid) row->value = NAN;
}
static void system_value(source_packet *packet, const char *key, const char *label, const char *group, double value) {
	observed(new_row(packet, key, label, group, "other", "B"), value);
}
void hwmac_close_smc(smc_context *context) {
	if (context->connection != 0) IOServiceClose(context->connection);
	memset(context, 0, sizeof(*context));
}
void hwmac_collect_smc(smc_context *context, source_packet *packet) {
	double start = hwmac_continuous_ms(); hwmac_facts(packet);
	if (context->connection == 0) {
		io_service_t service = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("AppleSMC"));
		if (service == 0) { packet->error = 10; goto done; }
		kern_return_t status = IOServiceOpen(service, mach_task_self(), 0, &context->connection);
		IOObjectRelease(service);
		if (status != KERN_SUCCESS) { packet->error = 11; packet->system_error = status; context->connection = 0; goto done; }
	}
	hwmac_read_smc_rows(context, packet, IOConnectCallStructMethod);
 done:
	packet->continuous_ms = hwmac_continuous_ms(); packet->awake_ms = hwmac_awake_ms(); packet->wall_seconds = wall_now(); packet->duration_ms = packet->continuous_ms - start;
}
static sensor_row *packet_row(source_packet *packet, const char *key) {
	for (unsigned i = 0; i < packet->count; i++) if (strcmp(packet->rows[i].key, key) == 0) return &packet->rows[i];
	return NULL;
}
static void withhold(sensor_row *row) { row->valid = false; row->value = NAN; row->error = 13; }
/* A running Mac draws power, so a System total (PSTR) of exactly 0 W is the SMC not measuring, never a reading: both owners of a
 * Mac17,15 in Stats issue 3759 saw PSTR and DC in power (PDTR) at 0.0 in every sample while the Mac drew 15 to 480 W. DC in power
 * is withheld only beside such a System total, because on a MacBook running on battery 0 W of DC input is true. */
static void withhold_false_zero_power(source_packet *packet) {
	sensor_row *total = packet_row(packet, "PSTR"), *input = packet_row(packet, "PDTR");
	if (total == NULL || !total->valid || total->value != 0) return;
	withhold(total);
	if (input != NULL && input->valid && input->value == 0) withhold(input);
}
void hwmac_read_smc_rows(smc_context *context, source_packet *packet, smc_transport transport) {
	bool broken = false;
	for (size_t i = 0; i < hwmac_catalog_count(); i++) {
		const sensor_spec *spec = &HWMAC_CATALOG[i];
		if (!hwmac_row_applies(spec, packet)) continue;
		sensor_row *row = new_row(packet, spec->key, spec->label, spec->group, spec->kind, unit_for(spec->kind));
		if (row == NULL) { packet->error = 12; break; }
		uint8_t reply[80]; smc_result result = {0};
		uint32_t key = smc_key(spec->key);
		/* Metadata is bounded discovery, cached only for this connection. A key that failed any other way is asked again on the next read;
		 * a key the SMC says it does not have repeats that answer without a call until its recheck comes up. */
		if (context->sizes[i] == 0) {
			row->operation = 9;
			if (context->absent[i] > 0) { context->absent[i]--; row->error = 5; row->firmware_error = HWMAC_SMC_KEY_NOT_FOUND; continue; }
			result = smc_read_request(context->connection, 9, key, 0, 0, reply, transport);
			if (result.code == 0) {
				context->types[i] = smc_u32(reply + 32); context->sizes[i] = smc_u32(reply + 28);
				if (context->sizes[i] == 0 || context->sizes[i] > 32) { result.code = 2; context->sizes[i] = 0; }
			} else if (result.code == 5 && result.firmware_code == HWMAC_SMC_KEY_NOT_FOUND) {
				unsigned wait = context->absent_wait[i] == 0 ? 1 : context->absent_wait[i] * 2u;
				if (wait > HWMAC_ABSENT_RECHECK_READS) wait = HWMAC_ABSENT_RECHECK_READS;
				context->absent_wait[i] = (uint8_t)wait;
				context->absent[i] = (uint8_t)(wait == HWMAC_ABSENT_RECHECK_READS ? wait + (i & 31) : wait);
			}
		}
		double acquired = NAN, acquired_wall = NAN;
		if (result.code == 0) { row->operation = 5; acquired = hwmac_continuous_ms(); acquired_wall = wall_now(); result = smc_read_request(context->connection, 5, key, context->sizes[i], 0, reply, transport); }
		if (result.code != 0) {
			row->error = result.code; row->system_error = result.system_code; row->firmware_error = result.firmware_code;
			if (result.code == 3) broken = true;
			continue;
		}
		double value, minimum = spec->minimum, maximum = spec->maximum;
		if (spec->scope == 2 && !packet->model_measured) { minimum = HWMAC_FAMILY_MINIMUM_C; maximum = HWMAC_FAMILY_MAXIMUM_C; }
		if (!smc_decode(context->types[i], context->sizes[i], reply + 48, &value) || value < minimum || value > maximum) { row->error = 13; continue; }
		/* A parked core's placeholder is inside the family window, so it is named: withheld like any value that is not a temperature. */
		if (spec->scope == 2 && !packet->model_measured && (spec->parked & packet->variant) != 0 && value == HWMAC_PARKED_CORE_C) { row->error = 13; continue; }
		/* Age from the start of the actual read, never from a delayed return. */
		observed_at(row, value, acquired, acquired_wall);
	}
	withhold_false_zero_power(packet);
	if (broken) hwmac_close_smc(context);
}
static int compare_u64(const void *a, const void *b) {
	uint64_t aa = *(const uint64_t *)a, bb = *(const uint64_t *)b;
	return aa < bb ? -1 : aa > bb ? 1 : 0;
}
static uint64_t membership(uint64_t *members, size_t count) {
	qsort(members, count, sizeof(*members), compare_u64);
	uint64_t hash = UINT64_C(1469598103934665603);
	for (size_t i = 0; i < count; i++) for (unsigned shift = 0; shift < 64; shift += 8) { hash ^= (members[i] >> shift) & 255; hash *= UINT64_C(1099511628211); }
	return hash;
}
_Static_assert(sizeof(((struct ifmibdata *)0)->ifmd_name) == HWMAC_LINK_NAME, "interface name width");
/* getifaddrs if_data byte counters are u_int32_t and wrap every 4 GiB. The IFMIB
 * row for the same index carries if_data64, readable without an entitlement. */
static bool ifmib_counters(unsigned index, char name[HWMAC_LINK_NAME], uint64_t *received, uint64_t *sent, void *context) {
	(void)context;
	if (index > (unsigned)INT_MAX) return false;
	int mib[6] = { CTL_NET, PF_LINK, NETLINK_GENERIC, IFMIB_IFDATA, (int)index, IFDATA_GENERAL };
	struct ifmibdata data; size_t length = sizeof(data);
	if (sysctl(mib, 6, &data, &length, NULL, 0) != 0 || length != sizeof(data)) return false;
	memcpy(name, data.ifmd_name, HWMAC_LINK_NAME); *received = data.ifmd_data.ifi_ibytes; *sent = data.ifmd_data.ifi_obytes;
	return true;
}
void hwmac_network_from(source_packet *packet, const struct ifaddrs *list, hwmac_link_counters counters, void *context) {
	uint64_t members[128]; size_t count = 0; bool valid = true;
	for (const struct ifaddrs *item = list; item != NULL; item = item->ifa_next) {
		if (item->ifa_addr == NULL || item->ifa_addr->sa_family != AF_LINK || item->ifa_data == NULL || item->ifa_name == NULL) continue;
		const struct if_data *data = (const struct if_data *)item->ifa_data;
		if (data->ifi_type != IFT_ETHER || strncmp(item->ifa_name, "en", 2) != 0 || item->ifa_name[2] == 0) continue;
		bool digits = true; for (const char *part = item->ifa_name + 2; *part != 0; part++) if (*part < '0' || *part > '9') digits = false;
		if (!digits) continue;
		char *end = NULL; unsigned long index = strtoul(item->ifa_name + 2, &end, 10);
		if (end == NULL || *end != 0 || index > UINT32_MAX) continue;
		uint64_t member = (uint64_t)index; bool duplicate = false;
		for (size_t i = 0; i < count; i++) if (members[i] == member) duplicate = true;
		if (duplicate) continue;
		const struct sockaddr_dl *address = (const struct sockaddr_dl *)(const void *)item->ifa_addr;
		unsigned link_index = item->ifa_addr->sa_len >= offsetof(struct sockaddr_dl, sdl_index) + sizeof(address->sdl_index) ? address->sdl_index : 0;
		char name[HWMAC_LINK_NAME] = {0}; uint64_t received = 0, sent = 0;
		/* Any unreadable eligible link withholds the aggregate. An index reused since getifaddrs reports another name. */
		if (count == 128 || link_index == 0 || !counters(link_index, name, &received, &sent, context) || strncmp(name, item->ifa_name, sizeof(name)) != 0 || UINT64_MAX - packet->network_in < received || UINT64_MAX - packet->network_out < sent) { valid = false; break; }
		members[count++] = member; packet->network_in += received; packet->network_out += sent;
	}
	packet->network_valid = valid && count > 0; packet->network_members = membership(members, count);
}
static void network(source_packet *packet) {
	struct ifaddrs *list = NULL;
	if (getifaddrs(&list) != 0) return;
	hwmac_network_from(packet, list, ifmib_counters, NULL);
	freeifaddrs(list);
}
static bool dictionary_counter(CFDictionaryRef dictionary, CFStringRef key, uint64_t *value) {
	CFTypeRef property = CFDictionaryGetValue(dictionary, key); int64_t number = -1;
	if (property == NULL || CFGetTypeID(property) != CFNumberGetTypeID() || !CFNumberGetValue((CFNumberRef)property, kCFNumberSInt64Type, &number) || number < 0) return false;
	*value = (uint64_t)number; return true;
}
bool hwmac_image_location(CFTypeRef location) {
	return location != NULL && CFGetTypeID(location) == CFStringGetTypeID() && (CFEqual(location, CFSTR(kIOPropertyInterconnectFileKey)) || CFEqual(location, CFSTR(kIOPropertyInterconnectRAMKey)));
}
/* A disk image's driver counts bytes the drive under its file counts again, and a RAM disk's never reach a drive. Such a device says so
 * in its Physical Interconnect Location, as its own property (the in-kernel disk image device) or inside Protocol Characteristics. */
static bool image_driver(io_service_t service) {
	const IOOptionBits parents = kIORegistryIterateRecursively | kIORegistryIterateParents;
	CFTypeRef location = IORegistryEntrySearchCFProperty(service, kIOServicePlane, CFSTR(kIOPropertyPhysicalInterconnectLocationKey), kCFAllocatorDefault, parents);
	bool image = hwmac_image_location(location);
	if (location != NULL) CFRelease(location);
	if (image) return true;
	CFTypeRef protocol = IORegistryEntrySearchCFProperty(service, kIOServicePlane, CFSTR(kIOPropertyProtocolCharacteristicsKey), kCFAllocatorDefault, parents);
	if (protocol != NULL && CFGetTypeID(protocol) == CFDictionaryGetTypeID()) image = hwmac_image_location(CFDictionaryGetValue((CFDictionaryRef)protocol, CFSTR(kIOPropertyPhysicalInterconnectLocationKey)));
	if (protocol != NULL) CFRelease(protocol);
	return image;
}
static void storage(source_packet *packet) {
	io_iterator_t iterator = 0;
	if (IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching("IOBlockStorageDriver"), &iterator) != KERN_SUCCESS) return;
	uint64_t members[128]; size_t count = 0; bool valid = true; io_service_t service;
	while ((service = IOIteratorNext(iterator)) != 0) {
		uint64_t identifier = 0, read = 0, written = 0;
		/* Skipped before its counters are looked at, so an image without them cannot withhold the total, and it is no member either. */
		if (image_driver(service)) { IOObjectRelease(service); continue; }
		kern_return_t id_status = IORegistryEntryGetRegistryEntryID(service, &identifier);
		CFTypeRef stats = IORegistryEntryCreateCFProperty(service, CFSTR("Statistics"), kCFAllocatorDefault, 0);
		IOObjectRelease(service);
		bool duplicate = false; for (size_t i = 0; i < count; i++) if (members[i] == identifier) duplicate = true;
		bool found = id_status == KERN_SUCCESS && stats != NULL && CFGetTypeID(stats) == CFDictionaryGetTypeID() && dictionary_counter((CFDictionaryRef)stats, CFSTR("Bytes (Read)"), &read) && dictionary_counter((CFDictionaryRef)stats, CFSTR("Bytes (Write)"), &written);
		if (stats != NULL) CFRelease(stats);
		if (duplicate) continue;
		if (!found || count == 128 || UINT64_MAX - packet->storage_read < read || UINT64_MAX - packet->storage_write < written) { valid = false; continue; }
		members[count++] = identifier; packet->storage_read += read; packet->storage_write += written;
	}
	IOObjectRelease(iterator);
	packet->storage_valid = valid && count > 0; packet->storage_members = membership(members, count);
}
uint64_t hwmac_memory_used_pages(uint64_t internal, uint64_t purgeable, uint64_t wired, uint64_t compressed) {
	return (internal > purgeable ? internal - purgeable : 0) + wired + compressed;
}
/* GPU usage as the Mac's one accelerator reports it: "Device Utilization %" in IOAccelerator's PerformanceStatistics, a registry property any
 * process can read. A Mac with no accelerator that reports it, or with more than one, gets no row: one key cannot name two GPUs. */
static void gpu_usage(source_packet *packet) {
	io_iterator_t iterator = 0;
	if (IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching("IOAccelerator"), &iterator) != KERN_SUCCESS) return;
	unsigned reporting = 0; uint64_t percent = 0; io_service_t service;
	while ((service = IOIteratorNext(iterator)) != 0) {
		CFTypeRef statistics = IORegistryEntryCreateCFProperty(service, CFSTR("PerformanceStatistics"), kCFAllocatorDefault, 0);
		IOObjectRelease(service);
		if (statistics != NULL && CFGetTypeID(statistics) == CFDictionaryGetTypeID() && dictionary_counter((CFDictionaryRef)statistics, CFSTR("Device Utilization %"), &percent)) reporting++;
		if (statistics != NULL) CFRelease(statistics);
	}
	IOObjectRelease(iterator);
	if (reporting != 1) return;
	sensor_row *row = new_row(packet, "gpu-usage", "GPU usage", "GPU", "usage", "%");
	if (row != NULL && percent <= 100) observed(row, (double)percent); else if (row != NULL) row->error = 13;
}
void hwmac_collect_public(source_packet *packet) {
	/* This batch is not atomic across APIs. Its oldest possible acquisition
	 * bounds every aggregate, so a late storage call cannot freshen CPU data. */
	double start = hwmac_continuous_ms(), awake_start = hwmac_awake_ms(), wall_start = wall_now(); hwmac_facts(packet);
	mach_port_t host = mach_host_self();
	natural_t cpus = 0; processor_info_array_t info = NULL; mach_msg_type_number_t length = 0;
	if (host_processor_info(host, PROCESSOR_CPU_LOAD_INFO, &cpus, &info, &length) == KERN_SUCCESS) {
		if (cpus > 0 && cpus <= HWMAC_MAX_CPUS && length == cpus * CPU_STATE_MAX) {
			packet->cpu_count = cpus; packet->cpu_valid = true;
			for (unsigned cpu = 0; cpu < cpus; cpu++) for (unsigned state = 0; state < 4; state++) packet->cpu_ticks[cpu][state] = (uint32_t)info[cpu * 4 + state];
		}
		vm_deallocate(mach_task_self(), (vm_address_t)info, (vm_size_t)length * sizeof(integer_t));
	}
	uint64_t total = 0;
	if (sys_number("hw.memsize", &total, sizeof(total))) system_value(packet, "memory-total", "RAM total", "Memory", (double)total); else total = 0;
	/* Asks for revision 1, which holds every field read here, never for the build SDK's newest: a kernel answers with the newest revision
	 * it knows, so macOS 13 to 15 return 38 integers and 26.0 returns 40 where the 26.5 SDK's struct has 62 and the 27 SDK's 104. */
	vm_size_t page_size = 0; vm_statistics64_data_t vm; memset(&vm, 0, sizeof(vm)); mach_msg_type_number_t vm_count = HOST_VM_INFO64_REV1_COUNT;
	if (host_page_size(host, &page_size) == KERN_SUCCESS && host_statistics64(host, HOST_VM_INFO64, (host_info64_t)&vm, &vm_count) == KERN_SUCCESS && vm_count >= HOST_VM_INFO64_REV1_COUNT) {
		double used = (double)hwmac_memory_used_pages(vm.internal_page_count, vm.purgeable_count, vm.wire_count, vm.compressor_page_count) * page_size;
		system_value(packet, "memory-used", "RAM used", "Memory", used);
		if (total > 0) observed(new_row(packet, "memory-usage", "RAM usage", "Memory", "percent", "%"), fmin(100.0, 100.0 * used / (double)total));
		system_value(packet, "memory-free", "RAM free", "Memory", (double)vm.free_count * page_size);
		system_value(packet, "memory-active", "RAM active", "Memory", (double)vm.active_count * page_size);
		system_value(packet, "memory-inactive", "RAM inactive", "Memory", (double)vm.inactive_count * page_size);
		system_value(packet, "memory-wired", "RAM wired", "Memory", (double)vm.wire_count * page_size);
		system_value(packet, "memory-compressed", "RAM compr.", "Memory", (double)vm.compressor_page_count * page_size);
	}
	mach_port_deallocate(mach_task_self(), host);
	/* The kernel's memory pressure state as libdispatch names it (dispatch/source.h DISPATCH_MEMORYPRESSURE_): 1 normal, 2 warning, 4 critical.
	 * The sysctl is in the kernel source (bsd/kern/kern_memorystatus_notify.c) and in no SDK header, so any other answer is withheld. */
	int pressure = 0;
	if (sys_number("kern.memorystatus_vm_pressure_level", &pressure, sizeof(pressure))) {
		sensor_row *row = new_row(packet, "memory-pressure", "RAM pressure", "Memory", "count", "level");
		if (row != NULL && (pressure == 1 || pressure == 2 || pressure == 4)) observed(row, pressure); else if (row != NULL) row->error = 13;
	}
	struct xsw_usage swap;
	if (sys_number("vm.swapusage", &swap, sizeof(swap))) system_value(packet, "swap-used", "Swap used", "Memory", (double)swap.xsu_used);
	struct statfs disk;
	if (statfs("/", &disk) == 0 && disk.f_bsize > 0) {
		system_value(packet, "disk-root-total", "Disk total", "Storage", (double)disk.f_blocks * disk.f_bsize);
		system_value(packet, "disk-root-available", "Disk available", "Storage", (double)disk.f_bavail * disk.f_bsize);
	}
	network(packet); storage(packet); gpu_usage(packet);
	/* After the counters, so the cold font lookup of a first read (about 13 ms on Mac17,9) does not sit between the start stamp and the counters a rate divides by it. */
	CTFontRef font = CTFontCreateWithNameAndOptions(CFSTR("Tahoma-Bold"), 12, NULL, kCTFontOptionsPreventAutoActivation);
	if (font != NULL) { CFStringRef name = CTFontCopyPostScriptName(font); packet->font_available = name != NULL && CFEqual(name, CFSTR("Tahoma-Bold")); if (name != NULL) CFRelease(name); CFRelease(font); }
	packet->duration_ms = hwmac_continuous_ms() - start;
	packet->continuous_ms = start; packet->awake_ms = awake_start; packet->wall_seconds = wall_start;
	for (unsigned i = 0; i < packet->count; i++) { packet->rows[i].continuous_ms = start; packet->rows[i].wall_seconds = wall_start; }
}
/* NVMe reports the composite temperature in whole kelvin; this is the SI offset, which the Linux NVMe hwmon driver also uses. */
#define HWMAC_KELVIN_OFFSET 273.15
static bool dictionary_integer(CFDictionaryRef dictionary, CFStringRef key, int64_t *value) {
	CFTypeRef property = CFDictionaryGetValue(dictionary, key);
	return property != NULL && CFGetTypeID(property) == CFNumberGetTypeID() && CFNumberGetValue((CFNumberRef)property, kCFNumberSInt64Type, value);
}
/* Charge is Current Capacity as a percent of Max Capacity (IOPSKeys.h gives both in one unit, percent or mAh). Time to empty counts only on
 * battery power and time to full only while charging, and macOS answers -1 while it is still working an estimate out: no such time is a reading. */
void hwmac_battery_from(CFDictionaryRef description, battery_state *state) {
	int64_t current = -1, maximum = -1, minutes = -1;
	CFTypeRef charging = CFDictionaryGetValue(description, CFSTR(kIOPSIsChargingKey)), source = CFDictionaryGetValue(description, CFSTR(kIOPSPowerSourceStateKey));
	state->charging = charging != NULL && CFGetTypeID(charging) == CFBooleanGetTypeID() && CFBooleanGetValue(charging);
	state->discharging = source != NULL && CFGetTypeID(source) == CFStringGetTypeID() && CFEqual(source, CFSTR(kIOPSBatteryPowerValue));
	state->has_charge = dictionary_integer(description, CFSTR(kIOPSCurrentCapacityKey), &current) && dictionary_integer(description, CFSTR(kIOPSMaxCapacityKey), &maximum) && maximum > 0 && current >= 0 && current <= maximum;
	state->charge_percent = state->has_charge ? 100.0 * (double)current / (double)maximum : NAN;
	state->minutes_to_empty = state->discharging && dictionary_integer(description, CFSTR(kIOPSTimeToEmptyKey), &minutes) && minutes >= 0 ? minutes : -1;
	state->minutes_to_full = state->charging && dictionary_integer(description, CFSTR(kIOPSTimeToFullChargeKey), &minutes) && minutes >= 0 ? minutes : -1;
}
/* The present internal battery IOPowerSources lists, with its charge readings: present is 0 when it lists none (a desktop), -1 when it cannot answer. */
static void internal_battery(battery_state *state) {
	memset(state, 0, sizeof(*state)); state->present = -1; state->charge_percent = NAN; state->minutes_to_empty = state->minutes_to_full = -1;
	CFTypeRef info = IOPSCopyPowerSourcesInfo(); if (info == NULL) return;
	CFArrayRef list = IOPSCopyPowerSourcesList(info); if (list != NULL) state->present = 0;
	for (CFIndex i = 0; list != NULL && i < CFArrayGetCount(list) && state->present == 0; i++) {
		CFDictionaryRef description = IOPSGetPowerSourceDescription(info, CFArrayGetValueAtIndex(list, i));
		if (description == NULL) continue;
		CFTypeRef type = CFDictionaryGetValue(description, CFSTR(kIOPSTypeKey)), installed = CFDictionaryGetValue(description, CFSTR(kIOPSIsPresentKey));
		if (type != NULL && CFGetTypeID(type) == CFStringGetTypeID() && CFEqual(type, CFSTR(kIOPSInternalBatteryType)) && installed != NULL && CFGetTypeID(installed) == CFBooleanGetTypeID() && CFBooleanGetValue(installed)) { state->present = 1; hwmac_battery_from(description, state); }
	}
	if (list != NULL) CFRelease(list);
	CFRelease(info);
}
/* A non-negative number from a registry property, or from the BatteryData dictionary where macOS 27 moved the capacities. */
static bool battery_number(io_service_t battery, CFDictionaryRef data, CFStringRef key, uint64_t *value) {
	if (data != NULL && dictionary_counter(data, key, value)) return true;
	CFTypeRef property = IORegistryEntryCreateCFProperty(battery, key, kCFAllocatorDefault, 0); int64_t number = -1;
	bool found = property != NULL && CFGetTypeID(property) == CFNumberGetTypeID() && CFNumberGetValue((CFNumberRef)property, kCFNumberSInt64Type, &number) && number >= 0;
	if (property != NULL) CFRelease(property);
	if (found) *value = (uint64_t)number;
	return found;
}
static void battery(source_packet *packet) {
	double acquired = hwmac_continuous_ms(), acquired_wall = wall_now(); battery_state state; internal_battery(&state);
	if (state.present == 0) return;
	sensor_row *cycles = new_row(packet, "battery-cycles", "Battery cycles", "Battery", "count", "cycles");
	sensor_row *health = new_row(packet, "battery-health", "Battery health", "Battery", "percent", "%");
	if (cycles == NULL || health == NULL) { packet->error = 12; return; }
	/* The charge rows come from IOPowerSources alone, so a failed AppleSmartBattery lookup below does not take them away. */
	if (state.present == 1) {
		sensor_row *charge = new_row(packet, "battery-charge", "Battery charge", "Battery", "percent", "%");
		sensor_row *empty = new_row(packet, "battery-time-to-empty", "Time to empty", "Battery", "minutes", "min");
		sensor_row *full = new_row(packet, "battery-time-to-full", "Time to full", "Battery", "minutes", "min");
		if (charge == NULL || empty == NULL || full == NULL) { packet->error = 12; return; }
		if (state.has_charge) observed_at(charge, state.charge_percent, acquired, acquired_wall); else charge->error = 13;
		if (state.minutes_to_empty >= 0) observed_at(empty, (double)state.minutes_to_empty, acquired, acquired_wall); else empty->error = 13;
		if (state.minutes_to_full >= 0) observed_at(full, (double)state.minutes_to_full, acquired, acquired_wall); else full->error = 13;
	}
	io_service_t service = state.present < 0 ? 0 : IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("AppleSmartBattery"));
	if (service == 0) { cycles->error = health->error = 10; return; }
	/* CycleCount is kIOPMPSCycleCountKey. The capacities are read before BatteryData is released. */
	uint64_t count = 0, nominal = 0, design = 0; acquired = hwmac_continuous_ms(); acquired_wall = wall_now();
	if (battery_number(service, NULL, CFSTR(kIOPMPSCycleCountKey), &count)) observed_at(cycles, (double)count, acquired, acquired_wall); else cycles->error = 13;
	acquired = hwmac_continuous_ms(); acquired_wall = wall_now();
	CFTypeRef data = IORegistryEntryCreateCFProperty(service, CFSTR("BatteryData"), kCFAllocatorDefault, 0);
	CFDictionaryRef capacities = data != NULL && CFGetTypeID(data) == CFDictionaryGetTypeID() ? (CFDictionaryRef)data : NULL;
	/* Health is the nominal full charge capacity as a percent of design capacity. System Settings' Maximum Capacity uses a method Apple does not publish. */
	if (battery_number(service, capacities, CFSTR("NominalChargeCapacity"), &nominal) && battery_number(service, capacities, CFSTR(kIOPMPSDesignCapacityKey), &design) && nominal > 0 && design > 0) observed_at(health, 100.0 * (double)nominal / (double)design, acquired, acquired_wall);
	else health->error = 13;
	if (data != NULL) CFRelease(data);
	IOObjectRelease(service);
}
static bool internal_drive(io_service_t service) {
	CFTypeRef protocol = IORegistryEntrySearchCFProperty(service, kIOServicePlane, CFSTR(kIOPropertyProtocolCharacteristicsKey), kCFAllocatorDefault, kIORegistryIterateRecursively | kIORegistryIterateParents);
	bool internal = false;
	if (protocol != NULL && CFGetTypeID(protocol) == CFDictionaryGetTypeID()) {
		CFTypeRef location = CFDictionaryGetValue((CFDictionaryRef)protocol, CFSTR(kIOPropertyPhysicalInterconnectLocationKey));
		internal = location != NULL && CFGetTypeID(location) == CFStringGetTypeID() && CFEqual(location, CFSTR(kIOPropertyInternalKey));
	}
	if (protocol != NULL) CFRelease(protocol);
	return internal;
}
/* The internal NVMe drive's SMART composite temperature through the public NVMeSMARTLib plug-in. The user client is opened and closed per read. */
static void drive(source_packet *packet) {
	/* Matching the property alone walks the whole registry (2 to 9 ms on Mac17,9); the NVMe namespace is a block storage device. */
	CFMutableDictionaryRef match = IOServiceMatching("IOBlockStorageDevice");
	CFMutableDictionaryRef property = CFDictionaryCreateMutable(kCFAllocatorDefault, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
	if (match == NULL || property == NULL) { if (match != NULL) CFRelease(match); if (property != NULL) CFRelease(property); return; }
	CFDictionarySetValue(property, CFSTR(kIOPropertyNVMeSMARTCapableKey), kCFBooleanTrue); CFDictionarySetValue(match, CFSTR(kIOPropertyMatchKey), property); CFRelease(property);
	io_iterator_t iterator = 0; io_service_t service, internal = 0; unsigned drives = 0;
	/* IOServiceGetMatchingServices consumes the matching dictionary. */
	if (IOServiceGetMatchingServices(kIOMainPortDefault, match, &iterator) != KERN_SUCCESS) return;
	while ((service = IOIteratorNext(iterator)) != 0) {
		if (internal_drive(service) && drives++ == 0) { internal = service; continue; }
		IOObjectRelease(service);
	}
	IOObjectRelease(iterator);
	if (drives == 0) return;
	sensor_row *row = new_row(packet, "ssd-temperature", "SSD SMART", "Storage", "temperature", "°C");
	if (row == NULL) packet->error = 12;
	/* One key cannot name two internal drives, so a Mac with more than one gets no value instead of an arbitrary one. */
	else if (drives > 1) row->error = 13;
	else {
		IOCFPlugInInterface **plugin = NULL; IONVMeSMARTInterface **smart = NULL; SInt32 score = 0;
		kern_return_t status = IOCreatePlugInInterfaceForService(internal, kIONVMeSMARTUserClientTypeID, kIOCFPlugInInterfaceID, &plugin, &score);
		if (status != KERN_SUCCESS || plugin == NULL) { row->error = 11; row->system_error = status; }
		else {
			HRESULT result = (*plugin)->QueryInterface(plugin, CFUUIDGetUUIDBytes(kIONVMeSMARTInterfaceID), (LPVOID *)&smart);
			if (result != S_OK || smart == NULL) { row->error = 11; row->system_error = result; }
			else {
				NVMeSMARTData data; memset(&data, 0, sizeof(data));
				double acquired = hwmac_continuous_ms(), acquired_wall = wall_now();
				IOReturn read = (*smart)->SMARTReadData(smart, &data); uint16_t kelvin = data.TEMPERATURE;
				/* Zero kelvin means the drive reports no temperature. */
				if (read != kIOReturnSuccess) { row->error = 3; row->system_error = read; }
				else if (kelvin == 0) row->error = 13;
				else observed_at(row, (double)kelvin - HWMAC_KELVIN_OFFSET, acquired, acquired_wall);
				(*smart)->Release(smart);
			}
			IODestroyPlugInInterface(plugin);
		}
	}
	IOObjectRelease(internal);
}
void hwmac_collect_health(source_packet *packet) {
	double start = hwmac_continuous_ms(); hwmac_facts(packet);
	battery(packet); drive(packet);
	packet->continuous_ms = hwmac_continuous_ms(); packet->awake_ms = hwmac_awake_ms(); packet->wall_seconds = wall_now(); packet->duration_ms = packet->continuous_ms - start;
}
