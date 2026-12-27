import { Component, type ErrorInfo, type ReactNode } from "react";

type ErrorBoundaryProps = {
  /** What broke, for the log. */
  name: string;
  /** Shown in place of what broke. Nothing when left out. */
  fallback?: (error: Error, retry: () => void) => ReactNode;
  /** A new value (another tab, another file) gets a fresh try. */
  resetKey?: unknown;
  onError?: () => void;
  children: ReactNode;
};

/** Keeps a part that fails to draw from taking the whole window with it. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(`${this.props.name} failed to draw`, error, info.componentStack);
    this.props.onError?.();
  }

  componentDidUpdate(before: ErrorBoundaryProps) {
    if (this.state.error && before.resetKey !== this.props.resetKey) this.retry();
  }

  retry = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (error) return this.props.fallback?.(error, this.retry) ?? null;
    return this.props.children;
  }
}
