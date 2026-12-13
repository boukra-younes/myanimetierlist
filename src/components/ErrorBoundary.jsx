import { Component } from "react";

/** A rendering bug shows a way out instead of a blank page. Saved lists are untouched. */
export default class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="wrap">
        <h1>Something went wrong</h1>
        <p className="sub">Your lists are still saved in this browser.</p>
        <div><button type="button" className="primary" onClick={() => window.location.reload()}>Reload</button></div>
      </main>
    );
  }
}
