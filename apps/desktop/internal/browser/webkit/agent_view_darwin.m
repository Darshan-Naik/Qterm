//go:build !engine

#import "agent_view_darwin.h"
#import <QuartzCore/QuartzCore.h>

static const CGFloat kFrameWidth = 2;
static const CGFloat kGlowRadius = 9;
static const CGFloat kRippleSize = 40;
static const CFTimeInterval kFade = 0.15;
static const CFTimeInterval kRipple = 0.55;
static const CFTimeInterval kPress = 0.22;
static const CFTimeInterval kPassing = 1.2;

static NSColor *colorFromHex(NSString *hex) {
	unsigned int rgb = 0;
	NSString *digits = [hex hasPrefix:@"#"] ? [hex substringFromIndex:1] : hex;
	if (digits.length != 6 || ![[NSScanner scannerWithString:digits] scanHexInt:&rgb]) {
		return NSColor.controlAccentColor;
	}
	return [NSColor colorWithSRGBRed:((rgb >> 16) & 0xff) / 255.0
	                           green:((rgb >> 8) & 0xff) / 255.0
	                            blue:(rgb & 0xff) / 255.0
	                           alpha:1];
}

static double number(NSDictionary *d, NSString *key) {
	id v = [d isKindOfClass:[NSDictionary class]] ? d[key] : nil;
	return [v isKindOfClass:[NSNumber class]] ? [v doubleValue] : 0;
}

static NSString *text(NSDictionary *d, NSString *key) {
	id v = [d isKindOfClass:[NSDictionary class]] ? d[key] : nil;
	return [v isKindOfClass:[NSString class]] ? v : @"";
}

// The pointer, its tip at the origin.
static CGPathRef pointerPath(void) {
	static CGMutablePathRef path;
	static dispatch_once_t once;
	dispatch_once(&once, ^{
		path = CGPathCreateMutable();
		CGPathMoveToPoint(path, NULL, 0, 0);
		CGPathAddLineToPoint(path, NULL, 17, 6.9);
		CGPathAddLineToPoint(path, NULL, 9.7, 9.7);
		CGPathAddLineToPoint(path, NULL, 6.9, 17);
		CGPathCloseSubpath(path);
	});
	return path;
}

// Shown for a moment, then gone.
static CAAnimation *passing(void) {
	CAKeyframeAnimation *a = [CAKeyframeAnimation animationWithKeyPath:@"opacity"];
	a.values = @[ @1, @1, @0 ];
	a.keyTimes = @[ @0, @0.7, @1 ];
	a.duration = kPassing;
	return a;
}

// A short label on a rounded chip.
@interface QBWChip : CALayer
@property(nonatomic, strong) CALayer *dot;
@property(nonatomic, strong) CATextLayer *words;
- (void)setWords:(NSString *)words size:(CGFloat)size dot:(BOOL)dot;
@end

@implementation QBWChip
- (void)setWords:(NSString *)words size:(CGFloat)size dot:(BOOL)dot {
	if (!self.words) {
		self.words = [CATextLayer layer];
		[self addSublayer:self.words];
		self.shadowOpacity = 0.25;
		self.shadowRadius = 4;
		self.shadowOffset = CGSizeMake(0, 2);
		self.borderWidth = 1;
	}
	NSFont *font = [NSFont systemFontOfSize:size weight:NSFontWeightMedium];
	NSSize fits = [words sizeWithAttributes:@{NSFontAttributeName : font}];
	CGFloat pad = dot ? 10 : 6, lead = dot ? 12 : 0;
	CGFloat w = ceil(fits.width) + 1, h = ceil(fits.height);
	self.words.font = (__bridge CFTypeRef)font;
	self.words.fontSize = size;
	self.words.string = words;
	self.words.frame = CGRectMake(pad + lead, 3, w, h);
	self.bounds = CGRectMake(0, 0, pad * 2 + lead + w, h + 6);
	self.cornerRadius = dot ? (h + 6) / 2 : 6;
	if (dot && !self.dot) {
		self.dot = [CALayer layer];
		self.dot.cornerRadius = 3;
		[self addSublayer:self.dot];
	}
	self.dot.frame = CGRectMake(pad, (h + 6) / 2 - 3, 6, 6);
}
@end

@implementation QBWAgentView {
	NSDictionary *_view;
	NSInteger _step;
	CALayer *_root;
	CALayer *_frame;
	CAShapeLayer *_glow;
	QBWChip *_pill;
	CALayer *_target;
	CALayer *_cursor;
	CAShapeLayer *_pointer;
	CALayer *_ripple;
	QBWChip *_label;
}

+ (instancetype)over:(NSView *)page {
	QBWAgentView *v = [[self alloc] initWithFrame:page.bounds];
	v.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
	[page addSubview:v];
	return v;
}

- (instancetype)initWithFrame:(NSRect)frame {
	if (!(self = [super initWithFrame:frame])) return nil;
	self.wantsLayer = YES;
	self.layer.masksToBounds = YES;

	// Measured from the top left, like a page.
	_root = [CALayer layer];
	_root.geometryFlipped = YES;
	_root.opacity = 0;
	[self.layer addSublayer:_root];

	_glow = [CAShapeLayer layer];
	_glow.fillRule = kCAFillRuleEvenOdd;
	_glow.shadowOpacity = 0.5;
	_glow.shadowRadius = kGlowRadius;
	_glow.shadowOffset = CGSizeZero;
	_frame = [CALayer layer];
	_frame.borderWidth = kFrameWidth;
	_pill = [QBWChip layer];
	[_pill setWords:@"Agent is working here" size:12 dot:YES];

	_target = [CALayer layer];
	_target.borderWidth = 2;
	_target.cornerRadius = 4;
	_target.opacity = 0;

	_cursor = [CALayer layer];
	_ripple = [CALayer layer];
	_ripple.bounds = CGRectMake(0, 0, kRippleSize, kRippleSize);
	_ripple.cornerRadius = kRippleSize / 2;
	_ripple.borderWidth = 2;
	_ripple.opacity = 0;
	_pointer = [CAShapeLayer layer];
	_pointer.path = pointerPath();
	_pointer.strokeColor = NSColor.whiteColor.CGColor;
	_pointer.lineWidth = 1.5;
	_pointer.lineJoin = kCALineJoinRound;
	// A dark rim, so it stands out on a page as light as its edge.
	_pointer.shadowOpacity = 0.6;
	_pointer.shadowRadius = 1.5;
	_pointer.shadowOffset = CGSizeMake(0, 1);
	_label = [QBWChip layer];
	_label.anchorPoint = CGPointZero;
	_label.position = CGPointMake(16, 16);
	_label.opacity = 0;
	for (CALayer *l in @[ _ripple, _pointer, _label ]) [_cursor addSublayer:l];
	for (CALayer *l in @[ _glow, _frame, _pill, _target, _cursor ]) [_root addSublayer:l];
	return self;
}

- (NSView *)hitTest:(NSPoint)point {
	return nil;
}

- (void)layout {
	[super layout];
	[CATransaction begin];
	[CATransaction setDisableActions:YES];
	[self place];
	[CATransaction commit];
}

- (void)viewDidChangeBackingProperties {
	[super viewDidChangeBackingProperties];
	CGFloat scale = self.window.backingScaleFactor ?: 2;
	for (CALayer *l in @[ _pointer, _pill.words, _label.words ?: _pill.words ]) l.contentsScale = scale;
}

- (void)viewDidChangeEffectiveAppearance {
	[super viewDidChangeEffectiveAppearance];
	[self paint];
}

- (CGPoint)pointAt:(NSDictionary *)share {
	NSSize size = self.bounds.size;
	return CGPointMake(number(share, @"x") * size.width, number(share, @"y") * size.height);
}

- (void)place {
	NSSize size = self.bounds.size;
	_root.frame = self.bounds;
	_frame.frame = CGRectMake(0, 0, size.width, size.height);
	_glow.frame = _frame.frame;
	CGMutablePathRef ring = CGPathCreateMutable();
	CGPathAddRect(ring, NULL, CGRectInset(_frame.frame, -20, -20));
	CGPathAddRect(ring, NULL, _frame.frame);
	_glow.path = ring;
	_glow.shadowPath = NULL;
	CGPathRelease(ring);
	_pill.position = CGPointMake(round(size.width / 2), 8 + _pill.bounds.size.height / 2);
	_cursor.position = [self pointAt:_view[@"cursor"]];
	NSDictionary *t = _view[@"target"];
	if ([t isKindOfClass:[NSDictionary class]]) {
		CGPoint at = [self pointAt:t];
		_target.frame = CGRectInset(
		    CGRectMake(at.x, at.y, number(t, @"w") * size.width, number(t, @"h") * size.height), -2, -2);
	}
}

- (void)paint {
	NSColor *color = colorFromHex(text(_view, @"color"));
	[self.effectiveAppearance performAsCurrentDrawingAppearance:^{
		CGColorRef tint = color.CGColor;
		CGColorRef chip = NSColor.windowBackgroundColor.CGColor;
		CGColorRef words = NSColor.labelColor.CGColor;
		self->_frame.borderColor = tint;
		self->_glow.fillColor = tint;
		self->_glow.shadowColor = tint;
		self->_target.borderColor = tint;
		self->_pointer.fillColor = tint;
		self->_ripple.borderColor = tint;
		self->_ripple.backgroundColor = [color colorWithAlphaComponent:0.25].CGColor;
		self->_pill.borderColor = tint;
		self->_pill.dot.backgroundColor = tint;
		self->_label.borderColor = NSColor.separatorColor.CGColor;
		for (QBWChip *c in @[ self->_pill, self->_label ]) {
			c.backgroundColor = chip;
			c.words.foregroundColor = words;
		}
	}];
}

- (void)draw:(NSDictionary *)view {
	BOOL first = _view == nil;
	BOOL still = number(view, @"still") != 0;
	NSInteger step = (NSInteger)number(view, @"step");
	_view = view;

	[CATransaction begin];
	[CATransaction setDisableActions:YES];
	[self paint];
	CGPoint from = (_cursor.presentationLayer ?: _cursor).position;
	[self place];
	double glide = number(view, @"glideMs") / 1000;
	if (!first && !still && glide > 0) {
		CABasicAnimation *move = [CABasicAnimation animationWithKeyPath:@"position"];
		move.fromValue = [NSValue valueWithPoint:from];
		move.toValue = [NSValue valueWithPoint:_cursor.position];
		move.duration = glide;
		move.timingFunction = [CAMediaTimingFunction functionWithControlPoints:0.2:0:0:1];
		[_cursor addAnimation:move forKey:@"glide"];
	}
	if (first) {
		_root.opacity = 1;
		if (!still) {
			CABasicAnimation *appear = [CABasicAnimation animationWithKeyPath:@"opacity"];
			appear.fromValue = @0;
			appear.duration = kFade;
			[_root addAnimation:appear forKey:@"appear"];
		}
	}
	if (step != _step) [self act:view[@"action"] still:still];
	_step = step;
	[CATransaction commit];
}

- (void)act:(NSDictionary *)action still:(BOOL)still {
	NSString *kind = text(action, @"kind"), *words = text(action, @"label");
	[_target removeAllAnimations];
	[_label removeAllAnimations];
	if ([kind isEqualToString:@"type"]) [_target addAnimation:passing() forKey:@"passing"];
	if (words.length) {
		[_label setWords:words size:11 dot:NO];
		_label.words.contentsScale = self.window.backingScaleFactor ?: 2;
		[self paint];
		[_label addAnimation:passing() forKey:@"passing"];
	}
	if (![kind isEqualToString:@"click"] || still) return;
	CABasicAnimation *grow = [CABasicAnimation animationWithKeyPath:@"transform.scale"];
	grow.fromValue = @0.2;
	CABasicAnimation *fade = [CABasicAnimation animationWithKeyPath:@"opacity"];
	fade.fromValue = @0.9;
	fade.toValue = @0;
	CAAnimationGroup *ripple = [CAAnimationGroup animation];
	ripple.animations = @[ grow, fade ];
	ripple.duration = kRipple;
	ripple.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseOut];
	[_ripple addAnimation:ripple forKey:@"ripple"];
	CAKeyframeAnimation *press = [CAKeyframeAnimation animationWithKeyPath:@"transform.scale"];
	press.values = @[ @1, @0.78, @1 ];
	press.keyTimes = @[ @0, @0.35, @1 ];
	press.duration = kPress;
	[_pointer addAnimation:press forKey:@"press"];
}

- (void)leave {
	[CATransaction begin];
	[CATransaction setCompletionBlock:^{
		[self removeFromSuperview];
	}];
	[CATransaction setAnimationDuration:number(_view, @"still") != 0 ? 0 : kFade];
	_root.opacity = 0;
	[CATransaction commit];
}
@end
