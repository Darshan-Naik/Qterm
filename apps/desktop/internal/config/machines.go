package config

// DefaultOpenToMachines has the app answer the user's other computers. They
// still have to get in over ssh, which a Mac has off until its user turns it on.
const DefaultOpenToMachines = true

// OpenToMachinesEnabled reports whether the user's other computers may use this one.
func OpenToMachinesEnabled(cfg AppConfig) bool {
	return BoolOr(cfg.OpenToMachines, DefaultOpenToMachines)
}
