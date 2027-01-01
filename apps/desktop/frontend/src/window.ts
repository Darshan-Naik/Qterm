// The app's own window: its link to the engine first, then the page. The second
// has to be a dynamic import, as a bundle doesn't keep the order of two static ones.
import "./wailsLink";

void import("@qterm/ui/main");
