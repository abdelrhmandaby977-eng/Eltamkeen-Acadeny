import { UNAUTHED_ERR_MSG } from "@shared/const";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { createRoot } from "react-dom/client";
import { toast } from "sonner";
import superjson from "superjson";
import App from "./App";
import "./index.css";
import { trpc } from "./lib/trpc";

const signedOut = (error: Error) => {
  if (error.message !== UNAUTHED_ERR_MSG) return false;
  window.location.href = "/login";
  return true;
};
/** رسائل التحقق من الحقول بترجع كـJSON، فبنطلع منها أول رسالة. */
const readable = (error: Error) => {
  try {
    const m = JSON.parse(error.message)?.[0]?.message;
    return /[\u0600-\u06FF]/.test(m) ? m : "راجع البيانات اللي كتبتها.";
  } catch {
    return /[\u0600-\u06FF]/.test(error.message) ? error.message : "مفيش اتصال بالسيرفر. جرب تاني.";
  }
};

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1 } },
  queryCache: new QueryCache({ onError: e => void signedOut(e) }),
  mutationCache: new MutationCache({ onError: (e, _v, _c, m) => void (signedOut(e) || m.meta?.quiet || toast.error(readable(e))) }),
});
const client = trpc.createClient({ links: [httpBatchLink({ url: "/api/trpc", transformer: superjson })] });

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={client} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}><App /></QueryClientProvider>
  </trpc.Provider>,
);
