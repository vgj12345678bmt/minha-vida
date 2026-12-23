// Objetivos: a cena do pôr do sol. Estudo e trabalho sobem pela rua até o hospital;
// autocuidado e saúde vão pela areia até o sol. Cada bandeira fica onde o objetivo está:
// a que ficou mais atrás é a que está ficando para trás.
import { ROAD_PATH, SAND_PATH, SUNSET_SVG } from '../art/sunset';

export interface SceneGoal {
  id: string;
  name: string;
  pct: number;
  path: 'road' | 'sand';
  color: string;
}

function along(path: [number, number][], t: number): [number, number] {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    seg.push(d);
    total += d;
  }
  let want = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (want <= seg[i] || i === seg.length - 1) {
      const f = seg[i] ? Math.min(1, want / seg[i]) : 0;
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f];
    }
    want -= seg[i];
  }
  return path[path.length - 1];
}

export function GoalScene({ goals, hospital, onPick }: { goals: SceneGoal[]; hospital?: string; onPick?: (id: string) => void }) {
  const placed: { g: SceneGoal; x: number; y: number; ly: number }[] = [];
  for (const g of [...goals].sort((a, b) => a.pct - b.pct)) {
    const [x, y] = along(g.path === 'road' ? ROAD_PATH : SAND_PATH, 0.07 + 0.93 * (g.pct / 100));
    let ly = y - 40;
    for (const p of placed) if (Math.abs(p.ly - ly) < 24 && Math.abs(p.x - x) < 130) ly = p.ly - 26;
    placed.push({ g, x, y, ly });
  }
  const label = hospital?.trim();
  return (
    <svg className="goalscene" viewBox="0 0 390 560" role="img" aria-label={`Seus objetivos como um caminho. ${goals.map((g) => `${g.name}: ${g.pct}%`).join('. ')}`}>
      <g dangerouslySetInnerHTML={{ __html: SUNSET_SVG }} />
      {label && (() => {
        const w = label.length * 7.2 + 20;
        const cx = Math.min(334, 386 - w / 2);
        return (
        <g>
          <rect x={cx - w / 2} y={221} width={w} height={19} rx={9.5} fill="#fff" opacity={0.92} />
          <text x={cx} y={235} fontFamily="Source Serif 4, Georgia, serif" fontSize={13.6} fontWeight={600} fill="#B9566F" textAnchor="middle">{label}</text>
        </g>
        );
      })()}
      {placed.map(({ g, x, y, ly }) => {
        const toLeft = g.path === 'sand' || x > 300;
        const txt = `${g.name.length > 16 ? g.name.slice(0, 15) + '…' : g.name} ${g.pct}%`;
        const w = txt.length * 7.4 + 18;
        const lx = toLeft ? Math.max(6, x - w - 6) : Math.min(384 - w, x + 6);
        return (
          <g key={g.id} onClick={() => onPick?.(g.id)} style={{ cursor: onPick ? 'pointer' : undefined }}>
            <g transform={`translate(${x} ${y}) scale(${toLeft ? -0.85 : 0.85} 0.85)`}>
              <path d="M0 0V-46" stroke="#2E2433" strokeWidth="2" strokeLinecap="round" />
              <path d="M1-46H25L19-38L25-30H1z" fill={g.color} />
            </g>
            <rect x={lx} y={ly - 15} width={w} height={21} rx={10.5} fill="#fff" opacity={0.92} />
            <text x={lx + w / 2} y={ly} fontFamily="Source Serif 4, Georgia, serif" fontSize={15.3} fontWeight={700} fill="#2E2433" textAnchor="middle">{txt}</text>
          </g>
        );
      })}
    </svg>
  );
}
