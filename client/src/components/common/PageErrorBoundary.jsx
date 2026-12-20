import React from 'react';
import { Link } from 'react-router-dom';

export default class PageErrorBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error, info) {
    // Log the exception class and component stack, not API payloads or credentials.
    console.error('Destila page render failed', error?.name, info.componentStack);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <section role="alert" className="card p-6 space-y-3">
      <h2 className="font-semibold">This page could not be displayed</h2>
      <p className="text-sm text-slate-600">Your stored data is unchanged. Retry this page or return to the dashboard.</p>
      <div className="flex gap-2">
        <button className="btn btn-primary" onClick={() => this.setState({ failed: false })}>Retry page</button>
        <Link className="btn" to="/" onClick={() => this.setState({ failed: false })}>Return to dashboard</Link>
      </div>
    </section>;
  }
}
