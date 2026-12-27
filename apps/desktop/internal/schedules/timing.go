package schedules

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
)

// NextRunAfter returns the first run time after `from`.
func NextRunAfter(timing Timing, from time.Time) (time.Time, error) {
	switch timing.Kind {
	case KindInterval:
		mins := timing.EveryMinutes
		if mins < MinIntervalMinutes {
			return time.Time{}, fmt.Errorf("An interval has to be at least %d minute.", MinIntervalMinutes)
		}
		if mins > MaxIntervalMinutes {
			return time.Time{}, fmt.Errorf("An interval cannot exceed one year.")
		}
		return from.Add(time.Duration(mins) * time.Minute), nil
	case KindCron:
		return nextCron(timing.Expr, from)
	case KindOnce:
		at := time.UnixMilli(timing.At)
		if timing.At <= 0 {
			return time.Time{}, fmt.Errorf("That time can't be read.")
		}
		if !at.After(from) {
			return time.Time{}, fmt.Errorf("That time has already passed.")
		}
		return at, nil
	default:
		return time.Time{}, fmt.Errorf("Unknown schedule kind %q.", timing.Kind)
	}
}

// PreviewTiming checks a timing and returns the next run.
func PreviewTiming(timing Timing) TimingPreview {
	next, err := NextRunAfter(timing, time.Now())
	if err != nil {
		return TimingPreview{OK: false, Error: err.Error()}
	}
	return TimingPreview{OK: true, NextRunAt: next.UnixMilli()}
}

var momentLayouts = []string{
	time.RFC3339, "2006-01-02T15:04Z07:00",
	"2006-01-02T15:04:05", "2006-01-02T15:04",
	"2006-01-02 15:04:05", "2006-01-02 15:04",
}

// ParseMoment reads an ISO 8601 date and time, in loc unless it names a zone.
func ParseMoment(text string, loc *time.Location) (time.Time, bool) {
	for _, layout := range momentLayouts {
		if at, err := time.ParseInLocation(layout, strings.TrimSpace(text), loc); err == nil {
			return at, true
		}
	}
	return time.Time{}, false
}

// nextCron supports five-field cron (minute hour dom month dow) in local time.
// Fields support: number, *, */step, ranges (a-b), stepped ranges (a-b/step),
// lists (1,2,3), names for months and days (JAN, MON-FRI), and day-of-week 7
// as Sunday. When both dom and dow are
// restricted (neither is *), matching either satisfies standard cron semantics.
func nextCron(expr string, from time.Time) (time.Time, error) {
	fields := strings.Fields(strings.TrimSpace(expr))
	if len(fields) != 5 {
		return time.Time{}, fmt.Errorf("A cron schedule needs five fields: minute, hour, day of month, month, day of week.")
	}
	minuteF, _, err := parseField(fields[0], 0, 59, nil)
	if err != nil {
		return time.Time{}, fmt.Errorf("Bad minute in cron: %w", err)
	}
	hourF, _, err := parseField(fields[1], 0, 23, nil)
	if err != nil {
		return time.Time{}, fmt.Errorf("Bad hour in cron: %w", err)
	}
	domF, domWild, err := parseField(fields[2], 1, 31, nil)
	if err != nil {
		return time.Time{}, fmt.Errorf("Bad day of month in cron: %w", err)
	}
	monthF, _, err := parseField(fields[3], 1, 12, monthNames)
	if err != nil {
		return time.Time{}, fmt.Errorf("Bad month in cron: %w", err)
	}
	dowF, dowWild, err := parseField(fields[4], 0, 6, dayNames)
	if err != nil {
		return time.Time{}, fmt.Errorf("Bad day of week in cron: %w", err)
	}

	loc := from.Location()
	t := time.Date(from.Year(), from.Month(), from.Day(), from.Hour(), from.Minute(), 0, 0, loc).Add(time.Minute)
	// Search up to 4 years so leap-year schedules (Feb 29) resolve cleanly.
	limit := from.AddDate(4, 0, 1)

	for !t.After(limit) {
		if !monthF[int(t.Month())] {
			t = time.Date(t.Year(), t.Month()+1, 1, 0, 0, 0, 0, loc)
			continue
		}
		domMatch := domF[t.Day()]
		dowMatch := dowF[int(t.Weekday())]
		dayOK := domMatch && dowMatch
		if !domWild && !dowWild {
			dayOK = domMatch || dowMatch
		}
		if !dayOK {
			t = time.Date(t.Year(), t.Month(), t.Day()+1, 0, 0, 0, 0, loc)
			continue
		}
		if !hourF[t.Hour()] {
			t = time.Date(t.Year(), t.Month(), t.Day(), t.Hour()+1, 0, 0, 0, loc)
			continue
		}
		if !minuteF[t.Minute()] {
			t = t.Add(time.Minute)
			continue
		}
		return t, nil
	}
	return time.Time{}, fmt.Errorf("%q never comes around.", expr)
}

var (
	monthNames = []string{"JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"}
	dayNames   = []string{"SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"}
)

// fieldValue reads one value of a cron field: a number, or one of the field's
// names, the first of which is min.
func fieldValue(text string, min int, names []string) (int, error) {
	if i := slices.Index(names, strings.ToUpper(text)); i >= 0 {
		return min + i, nil
	}
	return strconv.Atoi(text)
}

func parseField(field string, min, max int, names []string) (map[int]bool, bool, error) {
	field = strings.TrimSpace(field)
	if field == "" {
		return nil, false, fmt.Errorf("empty field")
	}
	wildcard := field == "*"
	out := map[int]bool{}
	rawMax := max
	// A week may also end on Sunday, as 7.
	weekdays := max == 6
	if weekdays {
		rawMax = 7
	}
	addVal := func(v int) {
		if weekdays && v == 7 {
			v = 0
		}
		out[v] = true
	}

	for _, part := range strings.Split(field, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			return nil, false, fmt.Errorf("empty list entry in %q", field)
		}
		step := 1
		base := part
		if strings.Contains(part, "/") {
			halves := strings.Split(part, "/")
			if len(halves) != 2 {
				return nil, false, fmt.Errorf("bad step %q", part)
			}
			s, err := strconv.Atoi(halves[1])
			if err != nil || s <= 0 {
				return nil, false, fmt.Errorf("bad step %q", part)
			}
			step = s
			base = halves[0]
		}
		if base == "*" {
			for i := min; i <= max; i += step {
				addVal(i)
			}
			continue
		}
		if strings.Contains(base, "-") {
			ends := strings.Split(base, "-")
			if len(ends) != 2 {
				return nil, false, fmt.Errorf("bad range %q", part)
			}
			a, err1 := fieldValue(ends[0], min, names)
			b, err2 := fieldValue(ends[1], min, names)
			if weekdays && b == 0 && a > 0 {
				b = 7 // FRI-SUN
			}
			if err1 != nil || err2 != nil || a < min || b > rawMax || a > b {
				return nil, false, fmt.Errorf("bad range %q", part)
			}
			for i := a; i <= b; i += step {
				addVal(i)
			}
			continue
		}
		if strings.Contains(part, "/") {
			return nil, false, fmt.Errorf("bad step %q", part)
		}
		n, err := fieldValue(base, min, names)
		if err != nil || n < min || n > rawMax {
			return nil, false, fmt.Errorf("bad value %q", part)
		}
		addVal(n)
	}
	if len(out) == 0 {
		return nil, false, fmt.Errorf("empty field")
	}
	return out, wildcard, nil
}
