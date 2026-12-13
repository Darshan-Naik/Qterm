//go:build darwin

package appext

/*
#include <mach/mach.h>

// System-wide CPU ticks since boot, summed over all cores.
static int qtermCPUTicks(unsigned long long *busy, unsigned long long *idle) {
	static mach_port_t host = MACH_PORT_NULL;
	if (host == MACH_PORT_NULL) host = mach_host_self();
	host_cpu_load_info_data_t info;
	mach_msg_type_number_t count = HOST_CPU_LOAD_INFO_COUNT;
	if (host_statistics(host, HOST_CPU_LOAD_INFO, (host_info_t)&info, &count) != KERN_SUCCESS) return -1;
	*busy = (unsigned long long)info.cpu_ticks[CPU_STATE_USER] +
		info.cpu_ticks[CPU_STATE_SYSTEM] + info.cpu_ticks[CPU_STATE_NICE];
	*idle = info.cpu_ticks[CPU_STATE_IDLE];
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
