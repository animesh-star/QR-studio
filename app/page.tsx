import { ErrorBoundary } from "@/components/ErrorBoundary";
import QrStudioClient from "@/components/QrStudioClient";

export default function Home() {
  return (
    <ErrorBoundary>
      <QrStudioClient />
    </ErrorBoundary>
  );
}
