import { MotionConfig } from 'motion/react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { GameView } from './components/GameView';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unexpected runtime error',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Magic Geometry ErrorBoundary:', error, info.componentStack);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full flex items-center justify-center bg-[#F5F5F3] text-[#0E0E10] p-6">
          <div className="max-w-md w-full bg-[#FFFFFF] border-[3px] border-[#0E0E10] shadow-[0_6px_0_#0E0E10] p-6 space-y-4">
            <div className="text-xs font-mono font-extrabold uppercase tracking-widest text-[#BE123C]">
              Tesseract Recovery
            </div>
            <h1 className="text-lg font-extrabold tracking-tight">
              Une erreur inattendue est survenue
            </h1>
            <p className="text-xs font-mono text-[#4C4E54] break-words">
              {this.state.message.slice(0, 220)}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 px-4 bg-[#18181B] text-[#FFFFFF] border-2 border-[#0E0E10] text-xs font-mono font-extrabold uppercase cursor-pointer"
            >
              Recharger le jeu
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}>
      <AppErrorBoundary>
        <GameView />
      </AppErrorBoundary>
    </MotionConfig>
  );
}
