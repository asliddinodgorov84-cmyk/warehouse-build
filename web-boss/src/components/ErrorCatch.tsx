import { Component, ReactNode } from 'react';

type Props = { children: ReactNode; fallback?: ReactNode; onError?: () => void };
type State = { broken: boolean };

/** Catches React render crashes so the user never sees an empty white page. */
export class ErrorCatch extends Component<Props, State> {
  state: State = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    if (this.state.broken) {
      if (this.props.fallback !== undefined) return this.props.fallback;
      return (
        <div className="boot-fail" role="alert">
          <p>Не удалось загрузить, обновите страницу</p>
          <button type="button" onClick={() => window.location.reload()}>
            Обновить
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
