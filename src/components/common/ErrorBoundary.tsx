import React from 'react';

/** If a screen crashes, show a friendly message with a reload button instead of a blank page. The khata stays saved. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-4 text-center">
        <div className="bg-white rounded-3xl border border-line shadow-xl p-6 max-w-sm space-y-3">
          <h1 className="text-lg font-black text-brand-900">Kuch gadbad ho gayi 😕</h1>
          <p className="text-sm text-muted">Aapka khata surakshit hai. Page dobara kholein.</p>
          <button onClick={() => window.location.reload()} className="w-full py-3 rounded-xl bg-brand-900 text-white font-bold">
            Dobara kholein
          </button>
        </div>
      </div>
    );
  }
}
