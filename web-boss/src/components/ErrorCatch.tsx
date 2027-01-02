import { Component, ReactNode } from 'react';
import { tajikChosen } from '../tajik';

function uzChosen() {
  try {
    return localStorage.getItem('wh_lang') === 'uz';
  } catch {
    return false;
  }
}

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
      const uzbek = uzChosen();
      return (
        <div className="boot-fail" role="alert">
          <p>{tajik ? 'Саҳифа кушода нашуд. Онро нав кунед.' : uzbek ? 'Саҳифа юкланмади. Уни янгиланг.' : 'Не удалось загрузить, обновите страницу'}</p>
          <button type="button" onClick={() => window.location.reload()}>
            {tajik ? 'Нав кардан' : uzbek ? 'Янгилаш' : 'Обновить'}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
