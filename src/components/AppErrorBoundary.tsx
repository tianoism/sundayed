import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { failed: boolean }

export default class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Keep the fallback simple; application errors should not expose internal details.
  }

  render() {
    if (this.state.failed) return <main className="error-boundary-screen"><section className="home-card"><div className="home-icon" aria-hidden="true">✳</div><p className="eyebrow">SUNDAYED</p><h1>Something went wrong.</h1><p className="home-email">Please reload the app and try again.</p><button className="primary-button centered-button" type="button" onClick={() => window.location.reload()}>Reload Sundayed<span aria-hidden="true">↻</span></button></section></main>
    return this.props.children
  }
}
