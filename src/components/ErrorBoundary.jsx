import { Component } from "react";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex flex-col items-center justify-center h-screen bg-bg-0 text-white font-mono gap-4">
          <div className="text-4xl">⚠️</div>
          <h2 className="text-xl font-bold text-err">Something went wrong</h2>
          <p className="text-muted text-sm max-w-md text-center">{this.state.error.message}</p>
          <button
            onClick={() => this.setState({ error: null })}
            className="mt-4 px-6 py-2 bg-accent text-white rounded-lg font-semibold hover:bg-accent-hover transition"
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
