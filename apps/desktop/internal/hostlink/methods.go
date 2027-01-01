package hostlink

import (
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"reflect"
)

// Methods are a service's calls by name, as its window makes them.
type Methods struct{ byName map[string]reflect.Value }

var errorType = reflect.TypeFor[error]()

// notCalls are the service's own hooks, which no window calls.
var notCalls = map[string]bool{"ServiceName": true, "ServiceStartup": true, "ServiceShutdown": true}

// MethodsOf reads the exported methods of service, a pointer to a struct.
func MethodsOf(service any) *Methods {
	v := reflect.ValueOf(service)
	t := v.Type()
	out := &Methods{byName: map[string]reflect.Value{}}
	for i := range t.NumMethod() {
		if name := t.Method(i).Name; !notCalls[name] {
			out.byName[name] = v.Method(i)
		}
	}
	return out
}

// Numbers are the methods by the number the generated bindings call each by: a
// hash of its full name, which is service ("main.App") and its own.
func (m *Methods) Numbers(service string) map[uint32]string {
	out := make(map[uint32]string, len(m.byName))
	for name := range m.byName {
		h := fnv.New32a()
		_, _ = h.Write([]byte(service + "." + name))
		out[h.Sum32()] = name
	}
	return out
}

// Has reports whether there is such a method.
func (m *Methods) Has(name string) bool { _, ok := m.byName[name]; return ok }

// Call runs a method. Its results come back as the bindings expect them: one
// as it is, several as a list, an error as the error.
func (m *Methods) Call(name string, args []json.RawMessage) (result any, err error) {
	fn, ok := m.byName[name]
	if !ok {
		return nil, fmt.Errorf("this machine's Qterm has no %s", name)
	}
	t := fn.Type()
	if t.NumIn() != len(args) {
		return nil, fmt.Errorf("%s expects %d arguments, got %d", name, t.NumIn(), len(args))
	}
	in := make([]reflect.Value, len(args))
	for i, raw := range args {
		v := reflect.New(t.In(i))
		if err := json.Unmarshal(raw, v.Interface()); err != nil {
			return nil, fmt.Errorf("%s: argument %d: %w", name, i+1, err)
		}
		in[i] = v.Elem()
	}
	// One bad call must not end every session on the machine.
	defer func() {
		if e := recover(); e != nil {
			result, err = nil, fmt.Errorf("%s failed: %v", name, e)
		}
	}()
	var out []reflect.Value
	if t.IsVariadic() {
		out = fn.CallSlice(in)
	} else {
		out = fn.Call(in)
	}
	var values []any
	var errs []error
	for _, v := range out {
		if v.Type() == errorType {
			if !v.IsNil() {
				errs = append(errs, v.Interface().(error))
			}
			continue
		}
		values = append(values, v.Interface())
	}
	if len(errs) > 0 {
		return nil, errors.Join(errs...)
	}
	switch len(values) {
	case 0:
		return nil, nil
	case 1:
		return values[0], nil
	default:
		return values, nil
	}
}
