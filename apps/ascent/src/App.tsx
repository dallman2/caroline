import { useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { useScrollEngine } from './hooks/useScrollEngine';
import { useDepthObserver } from './hooks/useDepthObserver';
import { DepthSection } from './components/DepthSection';
import { ScrollIndicator } from './components/ScrollIndicator';

const DEPTH_DATA = [
  { depth: '01' as const, label: 'Depth 01', title: 'The Surface Level', description: 'Breaking free. OpenCode and DeepSeek V4. High-speed execution at scale.' },
  { depth: '02' as const, label: 'Depth 02', title: 'The Industrial Mid-Levels', description: 'Agentic scaffolding. Heavy lifting, complex refactors, fighting through the dark.' },
  { depth: '03' as const, label: 'Depth 03', title: 'The Deep Foundation', description: 'The Genesis. Raw ideation, manual refinement, pouring the architectural concrete.' },
];

function AscentView() {
  useScrollEngine();
  const activeDepth = useDepthObserver();

  useEffect(() => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('depth-active-0', 'depth-active-1', 'depth-active-2');
    if (activeDepth !== null) {
      root.classList.add(`depth-active-${activeDepth}`);
    }
  }, [activeDepth]);

  return (
    <main className="ascent">
      <ScrollIndicator />
      {DEPTH_DATA.map((item) => (
        <DepthSection key={item.depth} {...item} />
      ))}
    </main>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<AscentView />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
