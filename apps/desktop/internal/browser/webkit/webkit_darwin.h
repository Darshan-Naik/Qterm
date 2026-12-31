// Native pages for the built-in browser: one WKWebView per tab, laid over the
// app window's own web view at a rectangle the panel reports. All calls hop to
// the main thread; results come back through the Go callbacks in
// webkit_darwin.go.
#ifndef QTERM_BROWSER_WEBKIT_H
#define QTERM_BROWSER_WEBKIT_H

#include <stdbool.h>

void QBWSetHost(void *nsWindow);
// userScript runs beside the page's own scripts, ownScript out of their sight.
void QBWCreate(const char *tabID, const char *url, const char *userScript, const char *ownScript, const char *userAgent);
void QBWShow(const char *tabID, const char *paneID, double x, double y, double w, double h, double vw, double vh);
void QBWHide(const char *tabID);
void QBWHideAll(void);
// Keeps a page visible to itself, and drawn, wherever it is.
void QBWHold(const char *tabID, bool held);
void QBWLoad(const char *tabID, const char *url);
void QBWCommand(const char *tabID, int cmd);
void QBWDestroy(const char *tabID);
void QBWEval(const char *tabID, const char *js, bool pageWorld, long long callID);
void QBWSetPasswordScript(const char *js);
void QBWPasswordEval(const char *tabID, const char *js);
void QBWSnapshot(const char *tabID, const char *path, double x, double y, double w, double h, long long callID);
void QBWSnapshotAll(const char *tabID, const char *path, long long callID);
void QBWSize(const char *tabID, double w, double h);
// Draws an agent at work over the page (browser.AgentView as JSON); an empty
// view takes it away.
void QBWShowAgent(const char *tabID, const char *viewJSON);
void QBWAnswerMedia(const char *tabID, long long askID, bool allow);
void QBWFind(const char *tabID, const char *text, bool backwards, long long callID);
void QBWSetZoom(const char *tabID, double zoom);
void QBWSetUserAgent(const char *tabID, const char *ua);
void QBWPopOut(const char *tabID, const char *title);
void QBWDock(const char *tabID);

// Cookies and native WebExtensions (macOS 15.4+ for extensions).
void QBWSetCookies(const char *cookiesJSON, long long callID);
void QBWClearSiteData(const char *host, long long callID);
bool QBWExtensionsSupported(void);
void QBWLoadExtension(const char *key, const char *dirPath, const char *uniqueID, long long callID);
void QBWUnloadExtension(const char *key);
void QBWOpenExtensionPage(const char *key, const char *pageURL, const char *title, long long callID);
void QBWOpenDevTools(const char *tabID);
void QBWToggleAppDevTools(void *nsWindow);

#endif
