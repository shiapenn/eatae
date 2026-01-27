// Utility functions for generating decorative patterns for atmosphere templates
// These patterns are used for PDF export and web preview backgrounds

type Density = 'sparse' | 'medium' | 'dense';

const densityMap: Record<Density, number> = {
  sparse: 3,
  medium: 6,
  dense: 10,
};

/**
 * Generate traditional Chinese cloud pattern SVG
 */
export function generateCloudPattern(
  h: number,
  s: number,
  l: number,
  density: Density = 'medium'
): string {
  const count = densityMap[density];
  const color = `hsl(${h}, ${s}%, ${l}%)`;
  
  let clouds = '';
  for (let i = 0; i < count; i++) {
    const x = (i % 3) * 120 + Math.random() * 60;
    const y = Math.floor(i / 3) * 100 + Math.random() * 50;
    const scale = 0.3 + Math.random() * 0.4;
    const opacity = 0.03 + Math.random() * 0.03;
    
    clouds += `<g transform="translate(${x}, ${y}) scale(${scale})" opacity="${opacity}">
      <path d="M20 60 Q10 50 20 40 Q25 30 40 35 Q50 25 65 35 Q80 30 85 45 Q95 55 85 65 Q75 75 60 70 Q45 80 30 70 Q15 75 20 60" fill="${color}"/>
    </g>`;
  }
  
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">${clouds}</svg>`;
}

/**
 * Generate traditional wave pattern SVG
 */
export function generateWavePattern(
  h: number,
  s: number,
  l: number,
  density: Density = 'medium'
): string {
  const rows = densityMap[density];
  const color = `hsl(${h}, ${s}%, ${l}%)`;
  
  let waves = '';
  for (let i = 0; i < rows; i++) {
    const y = i * 40 + 20;
    const opacity = 0.04 + (i % 3) * 0.01;
    const offset = (i % 2) * 30;
    
    waves += `<path d="M${-20 + offset} ${y} Q${10 + offset} ${y - 15} ${40 + offset} ${y} Q${70 + offset} ${y + 15} ${100 + offset} ${y} Q${130 + offset} ${y - 15} ${160 + offset} ${y} Q${190 + offset} ${y + 15} ${220 + offset} ${y} Q${250 + offset} ${y - 15} ${280 + offset} ${y} Q${310 + offset} ${y + 15} ${340 + offset} ${y} Q${370 + offset} ${y - 15} ${400 + offset} ${y}" 
      stroke="${color}" 
      stroke-width="2" 
      fill="none" 
      opacity="${opacity}"/>`;
  }
  
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">${waves}</svg>`;
}

/**
 * Generate geometric lattice pattern SVG (traditional Chinese window design)
 */
export function generateLatticePattern(
  h: number,
  s: number,
  l: number,
  density: Density = 'medium'
): string {
  const cellSize = density === 'sparse' ? 80 : density === 'medium' ? 50 : 35;
  const color = `hsl(${h}, ${s}%, ${l}%)`;
  
  let lattice = '';
  const cols = Math.ceil(400 / cellSize);
  const rows = Math.ceil(400 / cellSize);
  
  for (let i = 0; i <= cols; i++) {
    const x = i * cellSize;
    lattice += `<line x1="${x}" y1="0" x2="${x}" y2="400" stroke="${color}" stroke-width="1" opacity="0.04"/>`;
  }
  
  for (let j = 0; j <= rows; j++) {
    const y = j * cellSize;
    lattice += `<line x1="0" y1="${y}" x2="400" y2="${y}" stroke="${color}" stroke-width="1" opacity="0.04"/>`;
  }
  
  // Add diagonal cross-hatching for traditional look
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if ((i + j) % 2 === 0) {
        const x = i * cellSize;
        const y = j * cellSize;
        lattice += `<line x1="${x}" y1="${y}" x2="${x + cellSize}" y2="${y + cellSize}" stroke="${color}" stroke-width="0.5" opacity="0.03"/>`;
        lattice += `<line x1="${x + cellSize}" y1="${y}" x2="${x}" y2="${y + cellSize}" stroke="${color}" stroke-width="0.5" opacity="0.03"/>`;
      }
    }
  }
  
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">${lattice}</svg>`;
}

/**
 * Generate scattered plum blossom pattern SVG
 */
export function generatePlumBlossomScatter(
  h: number,
  s: number,
  l: number,
  density: Density = 'medium'
): string {
  const count = densityMap[density] * 2;
  const color = `hsl(${h}, ${s}%, ${l}%)`;
  
  const petalPath = (cx: number, cy: number, angle: number, size: number) => {
    const rad = (angle * Math.PI) / 180;
    const px = cx + Math.cos(rad) * size;
    const py = cy + Math.sin(rad) * size;
    return `M${cx},${cy} Q${cx + Math.cos(rad - 0.3) * size * 1.5},${cy + Math.sin(rad - 0.3) * size * 1.5} ${px},${py} Q${cx + Math.cos(rad + 0.3) * size * 1.5},${cy + Math.sin(rad + 0.3) * size * 1.5} ${cx},${cy}`;
  };
  
  let blossoms = '';
  for (let i = 0; i < count; i++) {
    const cx = Math.random() * 400;
    const cy = Math.random() * 400;
    const size = 8 + Math.random() * 12;
    const rotation = Math.random() * 360;
    const opacity = 0.03 + Math.random() * 0.04;
    
    let petals = '';
    for (let a = 0; a < 5; a++) {
      petals += `<path d="${petalPath(0, 0, a * 72 - 90, size)}" fill="${color}"/>`;
    }
    petals += `<circle cx="0" cy="0" r="${size * 0.3}" fill="${color}"/>`;
    
    blossoms += `<g transform="translate(${cx}, ${cy}) rotate(${rotation})" opacity="${opacity}">${petals}</g>`;
  }
  
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">${blossoms}</svg>`;
}

/**
 * Generate diagonal rain pattern SVG (for Qingming atmosphere)
 */
export function generateRainPattern(
  h: number,
  s: number,
  l: number,
  density: Density = 'medium'
): string {
  const count = densityMap[density] * 15;
  const color = `hsl(${h}, ${s}%, ${l}%)`;
  
  let rain = '';
  for (let i = 0; i < count; i++) {
    const x = Math.random() * 450 - 50;
    const y = Math.random() * 400;
    const length = 15 + Math.random() * 25;
    const opacity = 0.02 + Math.random() * 0.03;
    
    rain += `<line x1="${x}" y1="${y}" x2="${x + length * 0.3}" y2="${y + length}" stroke="${color}" stroke-width="1" opacity="${opacity}" stroke-linecap="round"/>`;
  }
  
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">${rain}</svg>`;
}

/**
 * Generate texture configuration for PDF/web backgrounds
 */
export function generateTexture(config: { type: string; intensity: number }): {
  pattern: string;
  opacity: number;
  blendMode: string;
} {
  const { type, intensity } = config;
  
  const texturePatterns: Record<string, { pattern: string; blendMode: string }> = {
    paper: {
      pattern: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
        <filter id="noise">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="4" stitchTiles="stitch"/>
          <feColorMatrix type="saturate" values="0"/>
        </filter>
        <rect width="100" height="100" filter="url(#noise)" opacity="0.3"/>
      </svg>`,
      blendMode: 'multiply',
    },
    silk: {
      pattern: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
        <defs>
          <pattern id="silk" patternUnits="userSpaceOnUse" width="4" height="4">
            <path d="M0 0 L4 4 M4 0 L0 4" stroke="currentColor" stroke-width="0.3" opacity="0.1"/>
          </pattern>
        </defs>
        <rect width="100" height="100" fill="url(#silk)"/>
      </svg>`,
      blendMode: 'overlay',
    },
    stone: {
      pattern: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
        <filter id="stone">
          <feTurbulence type="turbulence" baseFrequency="0.05" numOctaves="3" stitchTiles="stitch"/>
          <feColorMatrix type="saturate" values="0"/>
        </filter>
        <rect width="100" height="100" filter="url(#stone)" opacity="0.2"/>
      </svg>`,
      blendMode: 'multiply',
    },
    wood: {
      pattern: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
        <defs>
          <pattern id="wood" patternUnits="userSpaceOnUse" width="100" height="10">
            <path d="M0 5 Q25 3 50 5 Q75 7 100 5" stroke="currentColor" stroke-width="0.5" fill="none" opacity="0.08"/>
          </pattern>
        </defs>
        <rect width="100" height="100" fill="url(#wood)"/>
      </svg>`,
      blendMode: 'multiply',
    },
    'ink-wash': {
      pattern: `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
        <filter id="inkwash">
          <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2"/>
          <feColorMatrix type="saturate" values="0"/>
          <feGaussianBlur stdDeviation="2"/>
        </filter>
        <rect width="200" height="200" filter="url(#inkwash)" opacity="0.15"/>
      </svg>`,
      blendMode: 'multiply',
    },
  };
  
  const texture = texturePatterns[type] || texturePatterns.paper;
  
  return {
    pattern: texture.pattern,
    opacity: intensity * 0.5, // Scale intensity to reasonable opacity range
    blendMode: texture.blendMode,
  };
}

/**
 * Get pattern generator function by type
 */
export function getPatternByType(
  patternType: string,
  h: number,
  s: number,
  l: number,
  density: Density = 'medium'
): string {
  const generators: Record<string, () => string> = {
    cloud: () => generateCloudPattern(h, s, l, density),
    wave: () => generateWavePattern(h, s, l, density),
    lattice: () => generateLatticePattern(h, s, l, density),
    'plum-blossom-scatter': () => generatePlumBlossomScatter(h, s, l, density),
    'rain-lines': () => generateRainPattern(h, s, l, density),
  };
  
  const generator = generators[patternType];
  return generator ? generator() : generators.cloud();
}

/**
 * Convert SVG string to data URL for CSS background usage
 */
export function svgToDataUrl(svg: string): string {
  const encoded = encodeURIComponent(svg)
    .replace(/'/g, '%27')
    .replace(/"/g, '%22');
  return `data:image/svg+xml,${encoded}`;
}
