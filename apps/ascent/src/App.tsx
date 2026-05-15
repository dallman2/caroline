import { BrowserRouter, Routes, Route } from 'react-router-dom';

function AscentView() {
  return (
    <main className="ascent">
      <section className="depth depth--03" data-depth="03">
        <div className="depth__content">
          <span className="depth__label">Depth 03</span>
          <h2>The Deep Foundation</h2>
          <p>The Genesis. Raw ideation, manual refinement, pouring the architectural concrete.</p>
        </div>
      </section>

      <section className="depth depth--02" data-depth="02">
        <div className="depth__content">
          <span className="depth__label">Depth 02</span>
          <h2>The Industrial Mid-Levels</h2>
          <p>Agentic scaffolding. Heavy lifting, complex refactors, fighting through the dark.</p>
        </div>
      </section>

      <section className="depth depth--01" data-depth="01">
        <div className="depth__content">
          <span className="depth__label">Depth 01</span>
          <h2>The Surface Level</h2>
          <p>Breaking free. OpenCode and DeepSeek V4. High-speed execution at scale.</p>
        </div>
      </section>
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
