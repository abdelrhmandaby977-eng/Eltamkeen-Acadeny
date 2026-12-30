import { Component, type ReactNode } from "react";

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { console.error(error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="grid min-h-screen place-items-center p-6 text-center"><div><h1 className="text-xl">الصفحة وقفت</h1><p className="mt-2 text-soft">حدّث الصفحة، ولو اتكررت كلم الإدارة.</p><button className="btn-main mt-6" onClick={() => window.location.reload()}>تحديث</button></div></main>;
  }
}
