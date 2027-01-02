import { flushSync } from 'react-dom';
import { SWEEP, sweepFrom, sweepPage } from '../components/liquid-glass/glass-sweep';

SWEEP.colors = ['#0c1b33', '#2563eb', '#60a5fa', '#dbeafe'];

export function runSweep(control, work, change, from = 'center') {
  if (!(control instanceof Element)) return false;
  return sweepPage({
    ...sweepFrom(control, from),
    under: null,
    colors: SWEEP.colors,
    work,
    change: () => flushSync(change),
  });
}
