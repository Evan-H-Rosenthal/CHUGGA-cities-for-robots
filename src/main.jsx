import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { algorithms, generateStreets } from './streets/index.js';
import StreetViewport from './StreetViewport.jsx';
import './styles.css';

function App() {
  const [algorithm, setAlgorithm] = useState(algorithms[0]);
  const [seed, setSeed] = useState('42');
  const [appliedSeed, setAppliedSeed] = useState(seed);
  const streets = useMemo(() => generateStreets(algorithm, appliedSeed), [algorithm, appliedSeed]);

  return (
    <main>
      <form onSubmit={event => {
        event.preventDefault();
        setAppliedSeed(seed.trim() ? seed : String(crypto.getRandomValues(new Uint32Array(1))[0]));
      }}>
        <label>
          Algorithm
          <select value={algorithm.id} onChange={event => {
            setAlgorithm(algorithms.find(option => option.id === event.target.value));
            if (seed.trim()) setAppliedSeed(seed);
          }}>
            {algorithms.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label>
          Seed
          <input value={seed} onChange={event => setSeed(event.target.value)} spellCheck={false} />
        </label>
        <button type="submit">Regenerate</button>
      </form>
      <StreetViewport streets={streets} />
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
