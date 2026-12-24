#ifndef QTERM_NOTCH_PANEL_H
#define QTERM_NOTCH_PANEL_H

// Desktop coordinates here are points with y down from the main screen's top.

typedef struct {
	double x, y, w, h;
} QtermNotchRect;

typedef struct {
	unsigned int id;
	QtermNotchRect frame;
	// The strip the camera housing takes, and the widths beside it. 0 without one.
	double safeTop, earLeft, earRight;
} QtermNotchScreen;

int QtermNotchScreens(QtermNotchScreen *out, int max);

// Which moves of the pointer to report. Any thread.
void QtermNotchWatch(const QtermNotchRect *zones, int count);

// These run on the main thread.
void QtermNotchPlace(void *window, QtermNotchRect at);
void QtermNotchSetKeyboard(void *window, int on);

#endif
