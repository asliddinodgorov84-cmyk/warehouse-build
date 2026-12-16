import { Component, ReactNode } from 'react';

type Props = { children: ReactNode };
type State = { broken: boolean };

/** Catches React render crashes so the user never sees an empty white page. */
export class ErrorCatch extends Component<Props, State> {
  state: State = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    if (this.state.broken) {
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
