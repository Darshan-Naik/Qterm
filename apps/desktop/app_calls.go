package main

import (
	"context"
	"encoding/json"

	"qterm/internal/machines"
)

// callHere answers a call on this computer.
type callHere func(args []json.RawMessage) (json.RawMessage, error)

// answerPage answers a call from a page, whether it is in the app's window or in
// a browser: what is about something on a machine is asked there, and what
// lists everything has the machines' added.
func (a *App) answerPage(ctx context.Context, method string, args []json.RawMessage, here callHere) (json.RawMessage, error) {
	if a.machines == nil || !a.machines.Any() {
		return here(args)
	}
	if result, ok, err := a.machines.Route(ctx, method, args); ok {
		if err == nil && (method == "FsMediaURL" || method == "ChatMediaFiles") {
			result = a.bringMedia(ctx, result)
		}
		return result, err
	}
	if answers, rest, ok, err := a.machines.Split(ctx, method, args); ok {
		if err != nil {
			return nil, err
		}
		if !rest.Skip {
			own, err := here(rest.Args)
			if err != nil {
				return nil, err
			}
			answers = append([]json.RawMessage{own}, answers...)
		}
		return machines.Join(answers...), nil
	}
	own, err := here(args)
	if err != nil {
		return nil, err
	}
	if all, ok := a.machines.Together(ctx, method, own); ok {
		return all, nil
	}
	return own, nil
}
