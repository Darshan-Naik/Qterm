//go:build windows

package pty

import (
	"fmt"
	"os"
	"os/exec"
	"sort"
	"strings"
	"sync"
	"unicode/utf16"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	modKernel32                   = windows.NewLazySystemDLL("kernel32.dll")
	procUpdateProcThreadAttribute = modKernel32.NewProc("UpdateProcThreadAttribute")
)

type windowsTerminal struct {
	hpc    windows.Handle
	inW    *os.File
	outR   *os.File
	proc   windows.Handle
	job    windows.Handle
	pid    int
	mu     sync.Mutex
	closed bool
	hpcOff sync.Once
}

func startTerminal(argv []string, cwd string, env []string, size Size) (terminal, error) {
	if len(argv) == 0 {
		return nil, fmt.Errorf("conpty: empty command")
	}
	exe := argv[0]
	if resolved, err := exec.LookPath(exe); err == nil {
		exe = resolved
	}
	fullArgv := append([]string{exe}, argv[1:]...)

	var inR, inW, outR, outW windows.Handle
	if err := windows.CreatePipe(&inR, &inW, nil, 0); err != nil {
		return nil, fmt.Errorf("conpty: stdin pipe: %w", err)
	}
	if err := windows.CreatePipe(&outR, &outW, nil, 0); err != nil {
		_ = windows.CloseHandle(inR)
		_ = windows.CloseHandle(inW)
		return nil, fmt.Errorf("conpty: stdout pipe: %w", err)
	}

	var hpc windows.Handle
	coord := windows.Coord{X: int16(max(1, size.Cols)), Y: int16(max(1, size.Rows))}
	if err := windows.CreatePseudoConsole(coord, inR, outW, 0, &hpc); err != nil {
		_ = windows.CloseHandle(inR)
		_ = windows.CloseHandle(inW)
		_ = windows.CloseHandle(outR)
		_ = windows.CloseHandle(outW)
		return nil, fmt.Errorf("conpty: create: %w", err)
	}
	// ConPTY duplicated the child ends of the pipes; close ours so EOF
	// propagates cleanly when the pseudo console is closed.
	_ = windows.CloseHandle(inR)
	_ = windows.CloseHandle(outW)

	attrList, err := windows.NewProcThreadAttributeList(1)
	if err != nil {
		windows.ClosePseudoConsole(hpc)
		_ = windows.CloseHandle(inW)
		_ = windows.CloseHandle(outR)
		return nil, fmt.Errorf("conpty: attr list: %w", err)
	}
	defer attrList.Delete()

	// PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE takes the HPCON handle value directly
	// (not a pointer to it). Call kernel32 directly so Go never sees a kernel
	// handle stored as an unsafe.Pointer.
	r1, _, callErr := procUpdateProcThreadAttribute.Call(
		uintptr(unsafe.Pointer(attrList.List())),
		0,
		windows.PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE,
		uintptr(hpc),
		unsafe.Sizeof(hpc),
		0,
		0,
	)
	if r1 == 0 {
		windows.ClosePseudoConsole(hpc)
		_ = windows.CloseHandle(inW)
		_ = windows.CloseHandle(outR)
		return nil, fmt.Errorf("conpty: attach attr: %w", callErr)
	}

	cmdLine, err := windows.UTF16PtrFromString(windows.ComposeCommandLine(fullArgv))
	if err != nil {
		windows.ClosePseudoConsole(hpc)
		_ = windows.CloseHandle(inW)
		_ = windows.CloseHandle(outR)
		return nil, err
	}
	var cwdPtr *uint16
	if cwd != "" {
		cwdPtr, err = windows.UTF16PtrFromString(cwd)
		if err != nil {
			windows.ClosePseudoConsole(hpc)
			_ = windows.CloseHandle(inW)
			_ = windows.CloseHandle(outR)
			return nil, err
		}
	}
	envBlock := createEnvBlock(env)
	var envPtr *uint16
	if len(envBlock) > 0 {
		envPtr = &envBlock[0]
	}

	si := &windows.StartupInfoEx{
		StartupInfo:             windows.StartupInfo{Cb: uint32(unsafe.Sizeof(windows.StartupInfoEx{}))},
		ProcThreadAttributeList: attrList.List(),
	}
	var pi windows.ProcessInformation
	flags := uint32(windows.EXTENDED_STARTUPINFO_PRESENT | windows.CREATE_UNICODE_ENVIRONMENT)
	if err := windows.CreateProcess(nil, cmdLine, nil, nil, false, flags, envPtr, cwdPtr, &si.StartupInfo, &pi); err != nil {
		windows.ClosePseudoConsole(hpc)
		_ = windows.CloseHandle(inW)
		_ = windows.CloseHandle(outR)
		return nil, fmt.Errorf("conpty: start %s: %w", exe, err)
	}
	_ = windows.CloseHandle(pi.Thread)

	// Best-effort job object so Kill terminates descendant processes too.
	job := attachKillOnCloseJob(pi.Process)

	return &windowsTerminal{
		hpc:  hpc,
		inW:  os.NewFile(uintptr(inW), "conpty-in"),
		outR: os.NewFile(uintptr(outR), "conpty-out"),
		proc: pi.Process,
		job:  job,
		pid:  int(pi.ProcessId),
	}, nil
}

func attachKillOnCloseJob(proc windows.Handle) windows.Handle {
	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return 0
	}
	info := windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{
		BasicLimitInformation: windows.JOBOBJECT_BASIC_LIMIT_INFORMATION{
			LimitFlags: windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
		},
	}
	if _, err := windows.SetInformationJobObject(
		job,
		windows.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&info)),
		uint32(unsafe.Sizeof(info)),
	); err != nil {
		_ = windows.CloseHandle(job)
		return 0
	}
	if err := windows.AssignProcessToJobObject(job, proc); err != nil {
		_ = windows.CloseHandle(job)
		return 0
	}
	return job
}

// createEnvBlock formats env as a case-insensitively deduplicated, sorted
// UTF-16 environment block (KEY=VALUE\0...\0\0) for CREATE_UNICODE_ENVIRONMENT.
func createEnvBlock(env []string) []uint16 {
	if len(env) == 0 {
		return []uint16{0, 0}
	}
	seen := make(map[string]string, len(env))
	for _, kv := range env {
		k, _, ok := strings.Cut(kv, "=")
		if !ok || k == "" {
			continue
		}
		seen[strings.ToUpper(k)] = kv
	}
	keys := make([]string, 0, len(seen))
	for k := range seen {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var block []uint16
	for _, k := range keys {
		block = append(block, utf16.Encode([]rune(seen[k]))...)
		block = append(block, 0)
	}
	block = append(block, 0)
	return block
}

func (w *windowsTerminal) Read(p []byte) (int, error)  { return w.outR.Read(p) }
func (w *windowsTerminal) Write(p []byte) (int, error) { return w.inW.Write(p) }

func (w *windowsTerminal) Resize(size Size) error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.closed {
		return os.ErrClosed
	}
	return windows.ResizePseudoConsole(w.hpc, windows.Coord{
		X: int16(max(1, size.Cols)),
		Y: int16(max(1, size.Rows)),
	})
}

func (w *windowsTerminal) Wait() int {
	_, _ = windows.WaitForSingleObject(w.proc, windows.INFINITE)
	var code uint32
	if err := windows.GetExitCodeProcess(w.proc, &code); err != nil {
		code = 1
	}
	// Closing the pseudo console flushes remaining output and signals EOF on outR.
	w.closePseudoConsole()
	return int(code)
}

func (w *windowsTerminal) closePseudoConsole() {
	w.hpcOff.Do(func() {
		if w.hpc != 0 {
			windows.ClosePseudoConsole(w.hpc)
		}
	})
}

func (w *windowsTerminal) Kill() {
	w.mu.Lock()
	job := w.job
	proc := w.proc
	w.mu.Unlock()
	if job != 0 {
		_ = windows.TerminateJobObject(job, 1)
	}
	if proc != 0 {
		_ = windows.TerminateProcess(proc, 1)
	}
	_ = w.Close()
}

func (w *windowsTerminal) PID() int { return w.pid }

func (w *windowsTerminal) Close() error {
	w.mu.Lock()
	if w.closed {
		w.mu.Unlock()
		return nil
	}
	w.closed = true
	inW, outR, proc, job := w.inW, w.outR, w.proc, w.job
	w.job = 0
	w.proc = 0
	w.mu.Unlock()

	w.closePseudoConsole()
	if inW != nil {
		_ = inW.Close()
	}
	if outR != nil {
		_ = outR.Close()
	}
	if job != 0 {
		_ = windows.CloseHandle(job)
	}
	if proc != 0 {
		_ = windows.CloseHandle(proc)
	}
	return nil
}
