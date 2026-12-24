// An agent at work in a tab, drawn over its page: a frame, a word saying so,
// and its cursor moving, clicking and typing. It is the app's own view, never
// part of the page: the page can't tell, and a picture of the page leaves it
// out. The pointer goes through all of it.
#ifndef QTERM_BROWSER_AGENT_VIEW_H
#define QTERM_BROWSER_AGENT_VIEW_H

#import <Cocoa/Cocoa.h>

@interface QBWAgentView : NSView
// Lays a view over page, covering it, and returns it.
+ (instancetype)over:(NSView *)page;
// Draws view (browser.AgentView). Positions are shares of the page.
- (void)draw:(NSDictionary *)view;
// Fades out and goes.
- (void)leave;
@end

#endif
