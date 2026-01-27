import React from 'react';

interface MotifProps {
  color?: string;
  size?: number;
  className?: string;
  style?: 'outline' | 'filled' | 'brushstroke' | 'stamp';
}

// Traditional Chinese Lantern
const Lantern: React.FC<MotifProps> = ({ color = 'currentColor', size = 100, className, style = 'filled' }) => (
  <svg viewBox="0 0 100 100" width={size} height={size} className={className} fill="none">
    {style === 'outline' || style === 'brushstroke' ? (
      <>
        <ellipse cx="50" cy="50" rx="25" ry="35" stroke={color} strokeWidth={style === 'brushstroke' ? 3 : 2} />
        <path d="M35 50 Q50 30 65 50" stroke={color} strokeWidth={style === 'brushstroke' ? 2 : 1.5} />
        <path d="M35 50 Q50 70 65 50" stroke={color} strokeWidth={style === 'brushstroke' ? 2 : 1.5} />
        <rect x="40" y="12" width="20" height="8" rx="2" stroke={color} strokeWidth={style === 'brushstroke' ? 2 : 1.5} />
        <path d="M45 88 L45 95 M50 88 L50 98 M55 88 L55 95" stroke={color} strokeWidth={style === 'brushstroke' ? 2 : 1.5} strokeLinecap="round" />
      </>
    ) : (
      <>
        <ellipse cx="50" cy="50" rx="25" ry="35" fill={color} opacity={style === 'stamp' ? 0.9 : 1} />
        <path d="M35 50 Q50 30 65 50" stroke={color === 'currentColor' ? '#fff' : '#fff'} strokeWidth="2" opacity="0.3" />
        <path d="M35 50 Q50 70 65 50" stroke="#fff" strokeWidth="2" opacity="0.3" />
        <rect x="40" y="12" width="20" height="8" rx="2" fill={color} />
        <path d="M45 88 L45 95 M50 88 L50 98 M55 88 L55 95" stroke={color} strokeWidth="2" strokeLinecap="round" />
      </>
    )}
  </svg>
);

// Plum Blossom (Five-petaled flower)
const PlumBlossom: React.FC<MotifProps> = ({ color = 'currentColor', size = 100, className, style = 'filled' }) => {
  const petalPath = (angle: number) => {
    const rad = (angle * Math.PI) / 180;
    const cx = 50 + Math.cos(rad) * 20;
    const cy = 50 + Math.sin(rad) * 20;
    return `M50,50 Q${50 + Math.cos(rad - 0.3) * 30},${50 + Math.sin(rad - 0.3) * 30} ${cx},${cy} Q${50 + Math.cos(rad + 0.3) * 30},${50 + Math.sin(rad + 0.3) * 30} 50,50`;
  };
  
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} fill="none">
      {[0, 72, 144, 216, 288].map((angle, i) => (
        style === 'outline' || style === 'brushstroke' ? (
          <path key={i} d={petalPath(angle - 90)} stroke={color} strokeWidth={style === 'brushstroke' ? 2.5 : 1.5} />
        ) : (
          <path key={i} d={petalPath(angle - 90)} fill={color} opacity={style === 'stamp' ? 0.85 : 1} />
        )
      ))}
      <circle cx="50" cy="50" r="8" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth="2" />
    </svg>
  );
};

// Willow Branch
const Willow: React.FC<MotifProps> = ({ color = 'currentColor', size = 100, className, style = 'filled' }) => (
  <svg viewBox="0 0 100 100" width={size} height={size} className={className} fill="none">
    <path 
      d="M50 10 Q45 30 40 50 Q35 70 30 90" 
      stroke={color} 
      strokeWidth={style === 'brushstroke' ? 3 : 2} 
      strokeLinecap="round"
      fill="none"
    />
    {[20, 35, 50, 65].map((y, i) => (
      <path 
        key={i}
        d={`M${50 - i * 2.5} ${y} Q${55 + i * 5} ${y + 15} ${45 + i * 3} ${y + 25}`}
        stroke={color}
        strokeWidth={style === 'brushstroke' ? 2 : 1.5}
        strokeLinecap="round"
        fill="none"
      />
    ))}
    {style !== 'outline' && [25, 40, 55, 70].map((y, i) => (
      <ellipse 
        key={`leaf-${i}`}
        cx={52 + i * 3} 
        cy={y + 10} 
        rx="4" 
        ry="8"
        fill={color}
        opacity={0.7}
        transform={`rotate(${20 + i * 10} ${52 + i * 3} ${y + 10})`}
      />
    ))}
  </svg>
);

// Full Moon
const Moon: React.FC<MotifProps> = ({ color = 'currentColor', size = 100, className, style = 'filled' }) => (
  <svg viewBox="0 0 100 100" width={size} height={size} className={className} fill="none">
    {style === 'outline' || style === 'brushstroke' ? (
      <circle cx="50" cy="50" r="40" stroke={color} strokeWidth={style === 'brushstroke' ? 3 : 2} />
    ) : (
      <>
        <circle cx="50" cy="50" r="40" fill={color} opacity={style === 'stamp' ? 0.85 : 1} />
        <circle cx="35" cy="40" r="8" fill={color} opacity="0.3" />
        <circle cx="60" cy="55" r="6" fill={color} opacity="0.25" />
        <circle cx="45" cy="65" r="5" fill={color} opacity="0.2" />
      </>
    )}
  </svg>
);

// Dragon (Stylized)
const Dragon: React.FC<MotifProps> = ({ color = 'currentColor', size = 100, className, style = 'filled' }) => (
  <svg viewBox="0 0 100 100" width={size} height={size} className={className} fill="none">
    <path 
      d="M15 50 Q25 35 40 40 Q55 45 60 35 Q70 25 85 30 Q95 35 90 50 Q85 65 70 60 Q55 55 45 65 Q35 75 20 70 Q10 65 15 50"
      stroke={style === 'outline' || style === 'brushstroke' ? color : 'none'}
      strokeWidth={style === 'brushstroke' ? 3 : 2}
      fill={style === 'outline' || style === 'brushstroke' ? 'none' : color}
      opacity={style === 'stamp' ? 0.85 : 1}
    />
    <circle cx="82" cy="35" r="3" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth="1.5" />
    <path d="M88 28 L92 22 M90 30 L96 26" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

// Lotus Flower
const Lotus: React.FC<MotifProps> = ({ color = 'currentColor', size = 100, className, style = 'filled' }) => (
  <svg viewBox="0 0 100 100" width={size} height={size} className={className} fill="none">
    {/* Center petal */}
    <path 
      d="M50 20 Q60 35 50 55 Q40 35 50 20" 
      stroke={style === 'outline' || style === 'brushstroke' ? color : 'none'}
      strokeWidth={style === 'brushstroke' ? 2 : 1.5}
      fill={style === 'outline' || style === 'brushstroke' ? 'none' : color}
    />
    {/* Side petals */}
    {[-25, 25].map((offset, i) => (
      <path 
        key={i}
        d={`M${50 + offset} 30 Q${50 + offset * 1.3} 45 ${50 + offset * 0.5} 58 Q${50 + offset * 0.7} 45 ${50 + offset} 30`}
        stroke={style === 'outline' || style === 'brushstroke' ? color : 'none'}
        strokeWidth={style === 'brushstroke' ? 2 : 1.5}
        fill={style === 'outline' || style === 'brushstroke' ? 'none' : color}
        opacity={0.8}
      />
    ))}
    {/* Outer petals */}
    {[-40, 40].map((offset, i) => (
      <path 
        key={`outer-${i}`}
        d={`M${50 + offset} 40 Q${50 + offset * 1.2} 52 ${50 + offset * 0.6} 62 Q${50 + offset * 0.8} 50 ${50 + offset} 40`}
        stroke={style === 'outline' || style === 'brushstroke' ? color : 'none'}
        strokeWidth={style === 'brushstroke' ? 2 : 1.5}
        fill={style === 'outline' || style === 'brushstroke' ? 'none' : color}
        opacity={0.6}
      />
    ))}
    {/* Base leaves */}
    <ellipse cx="35" cy="70" rx="20" ry="8" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth="1" opacity="0.5" />
    <ellipse cx="65" cy="70" rx="20" ry="8" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth="1" opacity="0.5" />
  </svg>
);

// Bamboo
const Bamboo: React.FC<MotifProps> = ({ color = 'currentColor', size = 100, className, style = 'filled' }) => (
  <svg viewBox="0 0 100 100" width={size} height={size} className={className} fill="none">
    {/* Main stalk */}
    <rect x="45" y="10" width="10" height="80" rx="2" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth={style === 'brushstroke' ? 2 : 1.5} />
    {/* Nodes */}
    {[25, 45, 65].map((y, i) => (
      <rect key={i} x="43" y={y} width="14" height="4" rx="1" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth="1" />
    ))}
    {/* Leaves */}
    <path d="M55 30 Q70 25 80 35 Q65 35 55 30" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth="1" />
    <path d="M55 50 Q75 45 85 55 Q70 55 55 50" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth="1" />
    <path d="M45 40 Q30 35 20 42 Q35 45 45 40" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth="1" />
  </svg>
);

// Traditional Cloud Pattern
const Cloud: React.FC<MotifProps> = ({ color = 'currentColor', size = 100, className, style = 'filled' }) => (
  <svg viewBox="0 0 100 100" width={size} height={size} className={className} fill="none">
    <path 
      d="M20 60 Q10 50 20 40 Q25 30 40 35 Q50 25 65 35 Q80 30 85 45 Q95 55 85 65 Q75 75 60 70 Q45 80 30 70 Q15 75 20 60"
      stroke={style === 'outline' || style === 'brushstroke' ? color : 'none'}
      strokeWidth={style === 'brushstroke' ? 3 : 2}
      fill={style === 'outline' || style === 'brushstroke' ? 'none' : color}
      opacity={style === 'stamp' ? 0.85 : 1}
    />
    {style !== 'outline' && (
      <>
        <circle cx="35" cy="50" r="5" fill={color} opacity="0.3" />
        <circle cx="55" cy="48" r="4" fill={color} opacity="0.25" />
      </>
    )}
  </svg>
);

// Wave Pattern
const Wave: React.FC<MotifProps> = ({ color = 'currentColor', size = 100, className, style = 'filled' }) => (
  <svg viewBox="0 0 100 100" width={size} height={size} className={className} fill="none">
    {[30, 50, 70].map((y, i) => (
      <path 
        key={i}
        d={`M0 ${y} Q15 ${y - 15} 30 ${y} Q45 ${y + 15} 60 ${y} Q75 ${y - 15} 90 ${y} Q100 ${y + 5} 100 ${y}`}
        stroke={color}
        strokeWidth={style === 'brushstroke' ? 3 : 2}
        fill="none"
        opacity={1 - i * 0.2}
      />
    ))}
    {style !== 'outline' && (
      <path 
        d="M10 55 Q25 45 40 55 Q55 65 70 55 Q85 45 95 55 L95 80 L10 80 Z"
        fill={color}
        opacity="0.15"
      />
    )}
  </svg>
);

// Firecracker
const Firecracker: React.FC<MotifProps> = ({ color = 'currentColor', size = 100, className, style = 'filled' }) => (
  <svg viewBox="0 0 100 100" width={size} height={size} className={className} fill="none">
    {/* Main body */}
    <rect x="40" y="25" width="20" height="50" rx="3" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth={style === 'brushstroke' ? 2.5 : 2} />
    {/* Decorative bands */}
    <rect x="40" y="35" width="20" height="4" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth="1" opacity="0.7" />
    <rect x="40" y="55" width="20" height="4" fill={style === 'outline' ? 'none' : color} stroke={color} strokeWidth="1" opacity="0.7" />
    {/* Fuse */}
    <path d="M50 25 Q55 15 50 10 Q45 5 50 0" stroke={color} strokeWidth={style === 'brushstroke' ? 2 : 1.5} fill="none" />
    {/* Sparks */}
    <path d="M45 5 L40 0 M55 5 L60 0 M50 0 L50 -5" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    {/* Tail */}
    <path d="M45 75 L45 85 M50 75 L50 90 M55 75 L55 85" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

// Export all motifs as a collection
export const AtmosphereMotifs = {
  lantern: Lantern,
  'plum-blossom': PlumBlossom,
  willow: Willow,
  moon: Moon,
  dragon: Dragon,
  lotus: Lotus,
  bamboo: Bamboo,
  cloud: Cloud,
  wave: Wave,
  firecracker: Firecracker,
} as const;

export type MotifType = keyof typeof AtmosphereMotifs;

// Helper function to get SVG string for PDF embedding
export function getSymbolSvg(
  element: string,
  style: 'outline' | 'filled' | 'brushstroke' | 'stamp' = 'filled',
  color: string = '#000000'
): string {
  const svgMap: Record<string, (s: typeof style, c: string) => string> = {
    lantern: (s, c) => {
      if (s === 'outline' || s === 'brushstroke') {
        return `<svg viewBox="0 0 100 100" fill="none"><ellipse cx="50" cy="50" rx="25" ry="35" stroke="${c}" stroke-width="${s === 'brushstroke' ? 3 : 2}"/><path d="M35 50 Q50 30 65 50" stroke="${c}" stroke-width="${s === 'brushstroke' ? 2 : 1.5}"/><path d="M35 50 Q50 70 65 50" stroke="${c}" stroke-width="${s === 'brushstroke' ? 2 : 1.5}"/><rect x="40" y="12" width="20" height="8" rx="2" stroke="${c}" stroke-width="${s === 'brushstroke' ? 2 : 1.5}"/><path d="M45 88 L45 95 M50 88 L50 98 M55 88 L55 95" stroke="${c}" stroke-width="${s === 'brushstroke' ? 2 : 1.5}" stroke-linecap="round"/></svg>`;
      }
      return `<svg viewBox="0 0 100 100" fill="none"><ellipse cx="50" cy="50" rx="25" ry="35" fill="${c}" opacity="${s === 'stamp' ? 0.9 : 1}"/><path d="M35 50 Q50 30 65 50" stroke="#fff" stroke-width="2" opacity="0.3"/><path d="M35 50 Q50 70 65 50" stroke="#fff" stroke-width="2" opacity="0.3"/><rect x="40" y="12" width="20" height="8" rx="2" fill="${c}"/><path d="M45 88 L45 95 M50 88 L50 98 M55 88 L55 95" stroke="${c}" stroke-width="2" stroke-linecap="round"/></svg>`;
    },
    'plum-blossom': (s, c) => {
      const petalPath = (angle: number) => {
        const rad = ((angle - 90) * Math.PI) / 180;
        const cx = 50 + Math.cos(rad) * 20;
        const cy = 50 + Math.sin(rad) * 20;
        return `M50,50 Q${50 + Math.cos(rad - 0.3) * 30},${50 + Math.sin(rad - 0.3) * 30} ${cx},${cy} Q${50 + Math.cos(rad + 0.3) * 30},${50 + Math.sin(rad + 0.3) * 30} 50,50`;
      };
      const petals = [0, 72, 144, 216, 288].map(a => 
        s === 'outline' || s === 'brushstroke' 
          ? `<path d="${petalPath(a)}" stroke="${c}" stroke-width="${s === 'brushstroke' ? 2.5 : 1.5}" fill="none"/>`
          : `<path d="${petalPath(a)}" fill="${c}" opacity="${s === 'stamp' ? 0.85 : 1}"/>`
      ).join('');
      return `<svg viewBox="0 0 100 100" fill="none">${petals}<circle cx="50" cy="50" r="8" fill="${s === 'outline' ? 'none' : c}" stroke="${c}" stroke-width="2"/></svg>`;
    },
    moon: (s, c) => {
      if (s === 'outline' || s === 'brushstroke') {
        return `<svg viewBox="0 0 100 100" fill="none"><circle cx="50" cy="50" r="40" stroke="${c}" stroke-width="${s === 'brushstroke' ? 3 : 2}"/></svg>`;
      }
      return `<svg viewBox="0 0 100 100" fill="none"><circle cx="50" cy="50" r="40" fill="${c}" opacity="${s === 'stamp' ? 0.85 : 1}"/><circle cx="35" cy="40" r="8" fill="${c}" opacity="0.3"/><circle cx="60" cy="55" r="6" fill="${c}" opacity="0.25"/></svg>`;
    },
    cloud: (s, c) => {
      const path = `M20 60 Q10 50 20 40 Q25 30 40 35 Q50 25 65 35 Q80 30 85 45 Q95 55 85 65 Q75 75 60 70 Q45 80 30 70 Q15 75 20 60`;
      if (s === 'outline' || s === 'brushstroke') {
        return `<svg viewBox="0 0 100 100" fill="none"><path d="${path}" stroke="${c}" stroke-width="${s === 'brushstroke' ? 3 : 2}"/></svg>`;
      }
      return `<svg viewBox="0 0 100 100" fill="none"><path d="${path}" fill="${c}" opacity="${s === 'stamp' ? 0.85 : 1}"/></svg>`;
    },
    lotus: (s, c) => {
      const isOutline = s === 'outline' || s === 'brushstroke';
      const sw = s === 'brushstroke' ? 2 : 1.5;
      return `<svg viewBox="0 0 100 100" fill="none">
        <path d="M50 20 Q60 35 50 55 Q40 35 50 20" stroke="${isOutline ? c : 'none'}" stroke-width="${sw}" fill="${isOutline ? 'none' : c}"/>
        <path d="M25 30 Q17.5 45 37.5 58 Q30 45 25 30" stroke="${isOutline ? c : 'none'}" stroke-width="${sw}" fill="${isOutline ? 'none' : c}" opacity="0.8"/>
        <path d="M75 30 Q82.5 45 62.5 58 Q70 45 75 30" stroke="${isOutline ? c : 'none'}" stroke-width="${sw}" fill="${isOutline ? 'none' : c}" opacity="0.8"/>
        <ellipse cx="35" cy="70" rx="20" ry="8" fill="${isOutline ? 'none' : c}" stroke="${c}" stroke-width="1" opacity="0.5"/>
        <ellipse cx="65" cy="70" rx="20" ry="8" fill="${isOutline ? 'none' : c}" stroke="${c}" stroke-width="1" opacity="0.5"/>
      </svg>`;
    },
    bamboo: (s, c) => {
      const isOutline = s === 'outline';
      const sw = s === 'brushstroke' ? 2 : 1.5;
      return `<svg viewBox="0 0 100 100" fill="none">
        <rect x="45" y="10" width="10" height="80" rx="2" fill="${isOutline ? 'none' : c}" stroke="${c}" stroke-width="${sw}"/>
        <rect x="43" y="25" width="14" height="4" rx="1" fill="${isOutline ? 'none' : c}" stroke="${c}" stroke-width="1"/>
        <rect x="43" y="45" width="14" height="4" rx="1" fill="${isOutline ? 'none' : c}" stroke="${c}" stroke-width="1"/>
        <rect x="43" y="65" width="14" height="4" rx="1" fill="${isOutline ? 'none' : c}" stroke="${c}" stroke-width="1"/>
        <path d="M55 30 Q70 25 80 35 Q65 35 55 30" fill="${isOutline ? 'none' : c}" stroke="${c}" stroke-width="1"/>
        <path d="M55 50 Q75 45 85 55 Q70 55 55 50" fill="${isOutline ? 'none' : c}" stroke="${c}" stroke-width="1"/>
      </svg>`;
    },
    wave: (s, c) => {
      const sw = s === 'brushstroke' ? 3 : 2;
      return `<svg viewBox="0 0 100 100" fill="none">
        <path d="M0 30 Q15 15 30 30 Q45 45 60 30 Q75 15 90 30 Q100 35 100 30" stroke="${c}" stroke-width="${sw}" fill="none"/>
        <path d="M0 50 Q15 35 30 50 Q45 65 60 50 Q75 35 90 50 Q100 55 100 50" stroke="${c}" stroke-width="${sw}" fill="none" opacity="0.8"/>
        <path d="M0 70 Q15 55 30 70 Q45 85 60 70 Q75 55 90 70 Q100 75 100 70" stroke="${c}" stroke-width="${sw}" fill="none" opacity="0.6"/>
      </svg>`;
    },
    willow: (s, c) => {
      const sw = s === 'brushstroke' ? 3 : 2;
      return `<svg viewBox="0 0 100 100" fill="none">
        <path d="M50 10 Q45 30 40 50 Q35 70 30 90" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" fill="none"/>
        <path d="M50 20 Q60 35 55 45" stroke="${c}" stroke-width="${sw - 0.5}" stroke-linecap="round" fill="none"/>
        <path d="M47.5 35 Q62.5 50 52.5 60" stroke="${c}" stroke-width="${sw - 0.5}" stroke-linecap="round" fill="none"/>
        <path d="M45 50 Q65 65 50 75" stroke="${c}" stroke-width="${sw - 0.5}" stroke-linecap="round" fill="none"/>
      </svg>`;
    },
    dragon: (s, c) => {
      const path = `M15 50 Q25 35 40 40 Q55 45 60 35 Q70 25 85 30 Q95 35 90 50 Q85 65 70 60 Q55 55 45 65 Q35 75 20 70 Q10 65 15 50`;
      if (s === 'outline' || s === 'brushstroke') {
        return `<svg viewBox="0 0 100 100" fill="none"><path d="${path}" stroke="${c}" stroke-width="${s === 'brushstroke' ? 3 : 2}"/><circle cx="82" cy="35" r="3" stroke="${c}" stroke-width="1.5" fill="none"/><path d="M88 28 L92 22 M90 30 L96 26" stroke="${c}" stroke-width="2" stroke-linecap="round"/></svg>`;
      }
      return `<svg viewBox="0 0 100 100" fill="none"><path d="${path}" fill="${c}" opacity="${s === 'stamp' ? 0.85 : 1}"/><circle cx="82" cy="35" r="3" fill="${c}"/><path d="M88 28 L92 22 M90 30 L96 26" stroke="${c}" stroke-width="2" stroke-linecap="round"/></svg>`;
    },
    firecracker: (s, c) => {
      const isOutline = s === 'outline';
      const sw = s === 'brushstroke' ? 2.5 : 2;
      return `<svg viewBox="0 0 100 100" fill="none">
        <rect x="40" y="25" width="20" height="50" rx="3" fill="${isOutline ? 'none' : c}" stroke="${c}" stroke-width="${sw}"/>
        <rect x="40" y="35" width="20" height="4" fill="${isOutline ? 'none' : c}" stroke="${c}" stroke-width="1" opacity="0.7"/>
        <rect x="40" y="55" width="20" height="4" fill="${isOutline ? 'none' : c}" stroke="${c}" stroke-width="1" opacity="0.7"/>
        <path d="M50 25 Q55 15 50 10 Q45 5 50 0" stroke="${c}" stroke-width="${sw - 0.5}" fill="none"/>
        <path d="M45 5 L40 0 M55 5 L60 0 M50 0 L50 -5" stroke="${c}" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M45 75 L45 85 M50 75 L50 90 M55 75 L55 85" stroke="${c}" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
    },
  };

  const generator = svgMap[element];
  return generator ? generator(style, color) : svgMap.cloud(style, color);
}

export default AtmosphereMotifs;
