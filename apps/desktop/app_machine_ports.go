package main

import (
	"context"
	"encoding/json"
	"slices"
	"time"

	"qterm/internal/config"
	"qterm/internal/machines"
	"qterm/internal/openports"
)

// Servers running on a machine, opened here: see internal/machines/forward.go.

const eventMachinePorts = "machine:ports"

// MachinePorts is what is open on a machine, and what of it is open here.
type MachinePorts struct {
	Forwards []machines.Forward `json:"forwards"`
	Servers  []openports.Port   `json:"servers"`
}

// ListeningPorts are the servers the user has running on this computer.
func (a *App) ListeningPorts() ([]openports.Port, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return openports.List(ctx)
}

// MachinePorts lists the servers running on a machine and the ports of it that
// are open here.
func (a *App) MachinePorts(id string) (MachinePorts, error) {
	out := MachinePorts{Forwards: a.machines.Forwards(id), Servers: []openports.Port{}}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	// Away, or with a Qterm from before it could be asked: what is known here.
	if raw, err := a.machines.Ask(ctx, id, "ListeningPorts"); err == nil {
		_ = json.Unmarshal(raw, &out.Servers)
	}
	return out, nil
}

// MachineForward opens a port of a machine's on this computer, now and whenever
// the machine is connected. local is the port wanted here, 0 for the same one or
// the next that is free.
func (a *App) MachineForward(id string, port, local int) (machines.Forward, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 40*time.Second)
	defer cancel()
	kept := slices.ContainsFunc(a.machines.Forwards(id), func(f machines.Forward) bool { return f.Port == port })
	f, err := a.machines.Forward(ctx, id, port, local)
	if err != nil && !kept {
		// It never worked, so it isn't tried again by itself.
		_ = a.machines.StopForward(id, port)
	}
	a.saveMachinePorts(id)
	return f, err
}

// MachineStopForward closes a port that was opened here.
func (a *App) MachineStopForward(id string, port int) error {
	if err := a.machines.StopForward(id, port); err != nil {
		return err
	}
	a.saveMachinePorts(id)
	return nil
}

func (a *App) saveMachinePorts(id string) {
	var ports []config.MachinePort
	for _, f := range a.machines.Forwards(id) {
		ports = append(ports, config.MachinePort{Port: f.Port, Local: f.Local})
	}
	if err := a.saveMachine(id, func(m *config.MachineMeta) { m.Ports = ports }); err != nil {
		println("machine ports:", err.Error())
	}
}
