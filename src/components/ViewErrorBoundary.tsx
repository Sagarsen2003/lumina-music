"use client";

import React from "react";
import { RotateCcw } from "lucide-react";

interface ViewErrorBoundaryProps {
  children: React.ReactNode;
  label?: string;
  inline?: boolean;
}

interface ViewErrorBoundaryState {
  hasError: boolean;
}

/**
 * Isolates failures in dynamic views or player overlays so the rest of
 * Lumina Music keeps playing cleanly with a one-tap recovery option.
 */
export class ViewErrorBoundary extends React.Component<
  ViewErrorBoundaryProps,
  ViewErrorBoundaryState
> {
  constructor(props: ViewErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ViewErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[ViewErrorBoundary:${this.props.label ?? "view"}]`, error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.inline) {
      return null;
    }

    return (
      <div className="liquid-glass rounded-[28px] p-8 sm:p-10 text-center space-y-4 my-4">
        <h2 className="text-lg sm:text-xl font-semibold text-white">
          Could not render {this.props.label ?? "this section"}
        </h2>
        <p className="text-xs sm:text-sm text-white/60 max-w-md mx-auto">
          Something went wrong while displaying this view. Retry to reload it
          without interrupting your music.
        </p>
        <button
          type="button"
          onClick={() => this.setState({ hasError: false })}
          className="liquid-glass-pill px-5 py-2.5 rounded-full inline-flex items-center gap-2 text-xs font-semibold text-white hover:bg-white/15 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }
}
