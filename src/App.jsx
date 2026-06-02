import ErrorBoundary from "./components/ErrorBoundary";
import WCAGAgent from "./components/WCAGAgentV3";

export default function App() {
  return (
    <ErrorBoundary>
      <WCAGAgent />
    </ErrorBoundary>
  );
}
