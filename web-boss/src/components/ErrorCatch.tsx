import { Component, ReactNode } from 'react';
import { tajikChosen } from '../tajik';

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
      const tajik = tajikChosen();
      return (
        <div className="boot-fail" role="alert">
          <p>{tajik ? 'Саҳифа кушода нашуд. Онро нав кунед.' : 'Не удалось загрузить, обновите страницу'}</p>
          <button type="button" onClick={() => window.location.reload()}>
            {tajik ? 'Нав кардан' : 'Обновить'}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
