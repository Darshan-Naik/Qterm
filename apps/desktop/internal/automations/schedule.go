package automations

import (
	"fmt"
	"strconv"
	"strings"
	"time"
)

// NextRunAfter returns the first run time after `from` for a schedule.
func NextRunAfter(schedule Schedule, from time.Time) (time.Time, error) {
	switch schedule.Kind {
	case "interval":
		mins := schedule.EveryMinutes
		if mins < MinIntervalMinutes {
			return time.Time{}, fmt.Errorf("An interval has to be at least %d minute.", MinIntervalMinutes)
		}
		return from.Add(time.Duration(mins) * time.Minute), nil
	case "cron":
		return nextCron(schedule.Expr, from)
	default:
		return time.Time{}, fmt.Errorf("Unknown schedule kind %q.", schedule.Kind)
	}
}

// PreviewSchedule checks a schedule and returns the next run.
func PreviewSchedule(schedule Schedule) SchedulePreview {
	next, err := NextRunAfter(schedule, time.Now())
	if err != nil {
		return SchedulePreview{OK: false, Error: err.Error()}
	}
	return SchedulePreview{OK: true, NextRunAt: next.UnixMilli()}
}

// nextCron supports five-field cron (minute hour dom month dow) in local time.
// Fields: number, *, */n, lists (1,2,3), ranges (1-5).
func nextCron(expr string, from time.Time) (time.Time, error) {
	fields := strings.Fields(strings.TrimSpace(expr))
	if len(fields) != 5 {
		return time.Time{}, fmt.Errorf("A cron schedule needs five fields: minute, hour, day of month, month, day of week.")
	}
	minuteF, err := parseField(fields[0], 0, 59)
	if err != nil {
		return time.Time{}, fmt.Errorf("Bad minute in cron: %w", err)
	}
	hourF, err := parseField(fields[1], 0, 23)
	if err != nil {
		return time.Time{}, fmt.Errorf("Bad hour in cron: %w", err)
	}
	domF, err := parseField(fields[2], 1, 31)
	if err != nil {
		return time.Time{}, fmt.Errorf("Bad day of month in cron: %w", err)
	}
	monthF, err := parseField(fields[3], 1, 12)
	if err != nil {
		return time.Time{}, fmt.Errorf("Bad month in cron: %w", err)
	}
	dowF, err := parseField(fields[4], 0, 6)
	if err != nil {
		return time.Time{}, fmt.Errorf("Bad day of week in cron: %w", err)
	}

	t := from.Truncate(time.Minute).Add(time.Minute)
	limit := from.Add(366 * 24 * time.Hour)
	for !t.After(limit) {
		if monthF[int(t.Month())] &&
			domF[t.Day()] &&
			dowF[int(t.Weekday())] &&
			hourF[t.Hour()] &&
			minuteF[t.Minute()] {
			return t, nil
		}
		t = t.Add(time.Minute)
	}
	return time.Time{}, fmt.Errorf("%q never comes around.", expr)
}

func parseField(field string, min, max int) (map[int]bool, error) {
	out := map[int]bool{}
	for _, part := range strings.Split(field, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		if part == "*" {
			for i := min; i <= max; i++ {
				out[i] = true
			}
			continue
		}
		if strings.HasPrefix(part, "*/") {
			step, err := strconv.Atoi(part[2:])
			if err != nil || step <= 0 {
				return nil, fmt.Errorf("bad step %q", part)
			}
			for i := min; i <= max; i += step {
				out[i] = true
			}
			continue
		}
		if strings.Contains(part, "-") {
			ends := strings.SplitN(part, "-", 2)
			a, err1 := strconv.Atoi(ends[0])
			b, err2 := strconv.Atoi(ends[1])
			if err1 != nil || err2 != nil || a < min || b > max || a > b {
				return nil, fmt.Errorf("bad range %q", part)
			}
			for i := a; i <= b; i++ {
				out[i] = true
			}
			continue
		}
		n, err := strconv.Atoi(part)
		if err != nil || n < min || n > max {
			return nil, fmt.Errorf("bad value %q", part)
		}
		out[n] = true
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("empty field")
	}
	return out, nil
}
