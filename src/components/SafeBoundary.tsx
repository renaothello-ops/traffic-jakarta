import { Component, type ErrorInfo, type ReactNode } from "react";
import { withTranslation, type WithTranslation } from "react-i18next";
import { recordClientError } from "../assets/lib/clientErrorLog";

type Props = {
  /** Short label used in logs, e.g. "LiveTrafficReportsSheet". */
  name: string;
  /** Called from the fallback's close button, e.g. to close the sheet that crashed. */
  onDismiss?: () => void;
  children?: ReactNode;
} & WithTranslation;

type State = { error: Error | null };

/**
 * Local error boundary for one sheet / panel.
 * A render error inside one overlay must not replace the whole app (map, nav HUD)
 * with the global crash screen. The fallback is a small card the user can retry or close.
 */
class SafeBoundaryInner extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    recordClientError(`boundary:${this.props.name}`, error, info.componentStack);
  }

  private retry = () => {
    this.setState({ error: null });
  };

  private dismiss = () => {
    this.setState({ error: null });
    this.props.onDismiss?.();
  };

  render() {
    if (!this.state.error) return this.props.children ?? null;
    const { t } = this.props;
    return (
      <div className="tj-section-error" role="alert">
        <p className="tj-section-error__title">{t("app.crashTitle")}</p>
        <p className="tj-section-error__body">{t("app.crashBody")}</p>
        <div className="tj-action-row">
          <button type="button" className="tj-btn tj-btn--primary tj-btn--compact" onClick={this.retry}>
            {t("app.tryAgain")}
          </button>
          {this.props.onDismiss ? (
            <button type="button" className="tj-btn tj-btn--ghost tj-btn--compact" onClick={this.dismiss}>
              {t("common.close")}
            </button>
          ) : null}
        </div>
      </div>
    );
  }
}

const SafeBoundary = withTranslation()(SafeBoundaryInner);
export default SafeBoundary;
