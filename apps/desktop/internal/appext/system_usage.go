package appext

import (
	"bufio"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"sync"
)

type cpuSample struct {
	idle  uint64
	total uint64
}

var (
	cpuMu      sync.Mutex
	lastCPU    cpuSample
	lastCPUPct float64
	cpuPrimed  bool
)

func readCPUSample() (cpuSample, bool) {
	return readPlatformCPU()
}

func readProcStat() (cpuSample, bool) {
	f, err := os.Open("/proc/stat")
	if err != nil {
		return cpuSample{}, false
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	if !sc.Scan() {
		return cpuSample{}, false
	}
	fields := strings.Fields(sc.Text())
	if len(fields) < 5 || fields[0] != "cpu" {
		return cpuSample{}, false
	}
	var vals []uint64
	for _, f := range fields[1:] {
		n, err := strconv.ParseUint(f, 10, 64)
		if err != nil {
			return cpuSample{}, false
		}
		vals = append(vals, n)
	}
	var total uint64
	for _, v := range vals {
		total += v
	}
	idle := vals[3]
	if len(vals) > 4 {
		idle += vals[4] // iowait
	}
	return cpuSample{idle: idle, total: total}, true
}

// CPU use is a rate between two readings; the first is taken at load so the
// first answer covers "since the app started" without blocking a caller.
func init() {
	if now, ok := readCPUSample(); ok {
		lastCPU = now
		cpuPrimed = true
	}
}

func systemCPUPercent() float64 {
	cpuMu.Lock()
	defer cpuMu.Unlock()
	now, ok := readCPUSample()
	if !ok {
		return lastCPUPct
	}
	if !cpuPrimed {
		lastCPU = now
		cpuPrimed = true
		return lastCPUPct
	}
	totalDelta := now.total - lastCPU.total
	idleDelta := now.idle - lastCPU.idle
	// Two callers a moment apart: too short a window to mean anything, so keep
	// the last answer and the older baseline.
	if totalDelta < 10 {
		return lastCPUPct
	}
	lastCPU = now
	busy := float64(totalDelta-idleDelta) / float64(totalDelta) * 100
	if busy < 0 {
		busy = 0
	}
	if busy > 100 {
		busy = 100
	}
	lastCPUPct = busy
	return lastCPUPct
}

func systemMemory() (used, total uint64) {
	total = uint64(0)
	switch runtime.GOOS {
	case "linux":
		return readMemInfo()
	case "darwin":
		return readDarwinMemory()
	default:
		return 0, 0
	}
}

func readMemInfo() (used, total uint64) {
	f, err := os.Open("/proc/meminfo")
	if err != nil {
		return 0, 0
	}
	defer f.Close()
	var memTotal, memAvailable uint64
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := sc.Text()
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		n, err := strconv.ParseUint(fields[1], 10, 64)
		if err != nil {
			continue
		}
		n *= 1024 // kB → bytes
		switch fields[0] {
		case "MemTotal:":
			memTotal = n
		case "MemAvailable:":
			memAvailable = n
		}
	}
	if memTotal == 0 {
		return 0, 0
	}
	if memAvailable > memTotal {
		memAvailable = memTotal
	}
	return memTotal - memAvailable, memTotal
}

func readDarwinMemory() (used, total uint64) {
	out, err := exec.Command("sysctl", "-n", "hw.memsize").Output()
	if err != nil {
		return 0, 0
	}
	total, _ = strconv.ParseUint(strings.TrimSpace(string(out)), 10, 64)
	vm, err := exec.Command("vm_stat").Output()
	if err != nil || total == 0 {
		return 0, total
	}
	pageSize := uint64(4096)
	var free, inactive, speculative, purgeable uint64
	for _, line := range strings.Split(string(vm), "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "page size of") {
			parts := strings.Fields(line)
			if len(parts) >= 4 {
				if n, err := strconv.ParseUint(parts[3], 10, 64); err == nil {
					pageSize = n
				}
			}
			continue
		}
		key, val, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		n, err := strconv.ParseUint(strings.TrimSpace(strings.TrimSuffix(val, ".")), 10, 64)
		if err != nil {
			continue
		}
		switch key {
		case "Pages free":
			free = n
		case "Pages inactive":
			inactive = n
		case "Pages speculative":
			speculative = n
		case "Pages purgeable":
			purgeable = n
		}
	}
	reclaimable := (free + inactive + speculative + purgeable) * pageSize
	if reclaimable > total {
		reclaimable = total
	}
	return total - reclaimable, total
}

func memoryPressure() *string {
	if runtime.GOOS != "darwin" {
		return nil
	}
	out, err := exec.Command("sysctl", "-n", "kern.memorystatus_vm_pressure_level").Output()
	if err != nil {
		return nil
	}
	level, err := strconv.Atoi(strings.TrimSpace(string(out)))
	if err != nil {
		return nil
	}
	var s string
	switch level {
	case 1:
		s = "normal"
	case 2:
		s = "warning"
	case 4:
		s = "critical"
	default:
		return nil
	}
	return &s
}

// GetSystemUsage returns best-effort CPU and memory, and with breakdown how
// much of it belongs to each session, terminal and the app itself.
func GetSystemUsage(breakdown bool) SystemUsage {
	groups := []SystemUsageGroup{}
	if breakdown {
		groups = usageBreakdown()
	}
	used, total := systemMemory()
	return SystemUsage{
		CPUPercent:       systemCPUPercent(),
		MemoryUsedBytes:  used,
		MemoryTotalBytes: total,
		MemoryPressure:   memoryPressure(),
		Groups:           groups,
	}
}
