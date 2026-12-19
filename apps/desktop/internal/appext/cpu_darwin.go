//go:build darwin

package appext

/*
#include <mach/mach.h>

// System-wide CPU ticks since boot, summed over all cores. Read per core with
// host_processor_info: host_statistics is rate limited per process (a random
// 2 to 10 calls a second), and past that it hands back a cached answer that
// makes CPU use read as zero.
static int qtermCPUTicks(unsigned long long *busy, unsigned long long *idle) {
	static mach_port_t host = MACH_PORT_NULL;
	if (host == MACH_PORT_NULL) host = mach_host_self();
	natural_t count = 0;
	processor_info_array_t info = NULL;
	mach_msg_type_number_t infoCount = 0;
	if (host_processor_info(host, PROCESSOR_CPU_LOAD_INFO, &count, &info, &infoCount) != KERN_SUCCESS) return -1;
	unsigned long long b = 0, i = 0;
	processor_cpu_load_info_t load = (processor_cpu_load_info_t)info;
	for (natural_t c = 0; c < count; c++) {
		b += (unsigned long long)load[c].cpu_ticks[CPU_STATE_USER] +
			load[c].cpu_ticks[CPU_STATE_SYSTEM] + load[c].cpu_ticks[CPU_STATE_NICE];
		i += load[c].cpu_ticks[CPU_STATE_IDLE];
	}
	vm_deallocate(mach_task_self(), (vm_address_t)info, (vm_size_t)infoCount * sizeof(integer_t));
	*busy = b;
	*idle = i;
	return 0;
}
*/
import "C"

func readPlatformCPU() (cpuSample, bool) {
	var busy, idle C.ulonglong
	if C.qtermCPUTicks(&busy, &idle) != 0 {
		return cpuSample{}, false
	}
	return cpuSample{idle: uint64(idle), total: uint64(busy) + uint64(idle)}, true
}
