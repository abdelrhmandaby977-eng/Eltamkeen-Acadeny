import { lazy, Suspense, useEffect } from "react";
import { Toaster } from "sonner";
import { Link, Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { Loading, SitePage } from "./components/kit";
import { Login, Register } from "./pages/Auth";
import Home from "./pages/Home";
import Portal from "./pages/Portal";
import Privacy from "./pages/Privacy";
import Sponsor from "./pages/Sponsor";

const Room = lazy(() => import("./pages/Room"));

export default function App() {
  const [path] = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [path]);
  return (
    <ErrorBoundary>
      <Toaster richColors position="top-center" dir="rtl" />
      <Suspense fallback={<Loading />}>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/login" component={Login} />
          <Route path="/register" component={Register} />
          <Route path="/privacy" component={Privacy} />
          <Route path="/sponsor" component={Sponsor} />
          <Route path="/room/:id">{p => <Room lessonId={Number(p.id)} />}</Route>
          <Route path="/portal/:page?">{p => <Portal page={p.page ?? ""} />}</Route>
          <Route><SitePage title="الصفحة مش موجودة"><Link href="/" className="btn-main">الرئيسية</Link></SitePage></Route>
        </Switch>
      </Suspense>
    </ErrorBoundary>
  );
}
