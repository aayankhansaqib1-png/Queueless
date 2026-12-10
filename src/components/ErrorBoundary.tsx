import React from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';
import { GlassIcon } from './GlassIcon.tsx';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode; onReset?: () => void },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; onReset?: () => void }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  handleRecover = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F4F1EA] dark:bg-[#111915] text-[#1A2E22] dark:text-[#E9E5DC]">
          <div className="group max-w-md w-full rounded-3xl border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-[#FBF9F5]/90 dark:bg-[#18241E]/90 backdrop-blur-md p-8 text-center space-y-5 shadow-xl">
            <div className="flex justify-center">
              <GlassIcon icon={ShieldAlert} size="lg" tone="terracotta" />
            </div>
            <div className="space-y-2">
              <p className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#A64516] dark:text-[#E07D4B]">
                Workspace Recovery
              </p>
              <h1 className="font-serif text-2xl font-semibold">
                Something interrupted the <span className="italic font-normal">display</span>
              </h1>
              <p className="text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                {this.state.errorMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleRecover}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full text-xs font-semibold bg-[#1A2E22] text-[#F4F1EA] dark:bg-[#78B892] dark:text-[#111915] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Recover Workspace</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
