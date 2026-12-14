import { Component, type ErrorInfo, type ReactNode } from "react";
import { withTranslation, type WithTranslation } from "react-i18next";
import { AuthProvider } from "./contexts/AuthContext";
import { UserProfileProvider } from "./contexts/UserProfileContext";
import AppShell from "./components/AppShell";
import LanguageDocumentSync from "./components/LanguageDocumentSync";
import { recordClientError } from "./assets/lib/clientErrorLog";
import "./i18n";

type BoundaryState = { error: Error | null; resetKey: number; detail: string | null };

class AppErrorBoundaryInner extends Component<
  { children: ReactNode } & WithTranslation,
  BoundaryState
> {
  state: BoundaryState = { error: null, resetKey: 0, detail: null };

  static getDerivedStateFromError(error: Error): Partial<BoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const entry = recordClientError("boundary:app", error, info.componentStack);
    this.setState({ detail: `${entry.message}\n${entry.stack ?? ""}`.trim() });
    if (import.meta.env.DEV) {
      console.error(error);
    }
  }

  private retry = () => {
    this.setState({ error: null, detail: null, resetKey: this.state.resetKey + 1 });
  };

  private backToMap = () => {
    this.setState({ error: null, detail: null, resetKey: this.state.resetKey + 1 });
    window.location.hash = "";
    window.history.replaceState({}, "", window.location.pathname);
  };

  render() {
    if (this.state.error) {
      const { t } = this.props;
      return (
        <div className="tj-crash-screen" role="alert">
          <h1>{t("app.crashTitle")}</h1>
          <p>{t("app.crashBody")}</p>
          <div className="tj-action-row">
            <button type="button" className="tj-btn tj-btn--primary" onClick={this.retry}>
              {t("app.tryAgain")}
            </button>
            <button type="button" className="tj-btn tj-btn--ghost" onClick={this.backToMap}>
              {t("app.backToMap")}
            </button>
          </div>
          {this.state.detail ? (
            <details className="tj-crash-screen__details">
              <summary>{t("app.errorDetails")}</summary>
              <pre>{this.state.detail}</pre>
            </details>
          ) : null}
        </div>
      );
    }
    return (
      <div key={this.state.resetKey}>{this.props.children}</div>
    );
  }
}

const AppErrorBoundary = withTranslation()(AppErrorBoundaryInner);

export default function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <UserProfileProvider>
          <LanguageDocumentSync />
          <AppShell />
        </UserProfileProvider>
      </AuthProvider>
    </AppErrorBoundary>
  );
}
