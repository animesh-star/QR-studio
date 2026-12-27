"use client";

import React from "react";

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    // Log minimal message without exposing stack traces to the UI
    console.error("QR Studio UI error:", error.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto my-10 max-w-md rounded-2xl border border-[#fecaca] bg-[#fef2f2] p-6 text-center text-[#991b1b]">
          <h2 className="text-base font-bold">Something went wrong</h2>
          <p className="mt-1.5 text-xs">
            The QR preview encountered an unexpected issue. Your saved links and credits are safe.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="mt-4 rounded-lg bg-[#111827] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1f2937]"
          >
            Try Again
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
