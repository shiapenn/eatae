/**
 * PDF Visual Elements
 * CSS generation for cultural visual identity elements in PDF exports
 */

import { BORDER_TOKENS, BorderId } from "@/data/design-tokens/borders";
import { PATTERN_TOKENS, PatternId } from "@/data/design-tokens/patterns";
import { TEXTURE_TOKENS, TextureId } from "@/data/design-tokens/textures";

/**
 * Generate CSS for border styling based on border token
 */
export function getBorderStyles(
  borderId: BorderId,
  accentColor: string,
  variant: "light" | "balanced" | "dark",
): {
  border: string;
  borderRadius: string;
  boxShadow: string;
  padding: string;
  borderImage?: string;
} {
  const token = BORDER_TOKENS[borderId];
  if (!token || borderId === "none") {
    return {
      border: "none",
      borderRadius: "0",
      boxShadow: "none",
      padding: "0",
    };
  }

  const opacity = variant === "dark" ? 0.4 : 0.3;
  const shadowOpacity = variant === "dark" ? 0.15 : 0.08;

  switch (borderId) {
    case "simple":
      return {
        border: `1px solid ${accentColor}`,
        borderRadius: "0",
        boxShadow: "none",
        padding: "8px",
      };
    case "double":
      return {
        border: `4px double ${accentColor}`,
        borderRadius: "2px",
        boxShadow: `0 2px 12px rgba(0,0,0,${shadowOpacity})`,
        padding: "12px",
      };
    case "cloud":
      // Chinese auspicious cloud border - flowing clouds around entire perimeter
      return {
        border: `3px solid transparent`,
        borderRadius: "8px",
        boxShadow: `0 4px 20px rgba(0,0,0,${shadowOpacity})`,
        padding: "24px",
        borderImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='400' viewBox='0 0 400 400'%3E%3Cdefs%3E%3Cpath id='cloud' d='M10 20Q5 20 5 15T10 10h15q8 0 10-5 2 5 10 5h15q5 0 5 5t-5 5H45q-8 0-10 5-2-5-10-5z'/%3E%3C/defs%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-width='2' opacity='${opacity}'%3E%3C!-- Top edge clouds --%3E%3Cpath d='M50 10q-8 0-12-5-4 5-12 5h-15q-6 0-6-6t6-6h15q8 0 12-5 4 5 12 5h20q8 0 12-5 4 5 12 5h20q8 0 12-5 4 5 12 5h20q8 0 12-5 4 5 12 5h20q8 0 12-5 4 5 12 5h20q8 0 12-5 4 5 12 5h15q6 0 6 6t-6 6h-15q-8 0-12 5-4-5-12-5'/%3E%3C!-- Right edge clouds --%3E%3Cpath d='M390 50q5-8 10-12 5 4 10 12v15q0 6 6 6t6-6v-15q0-8 5-12-5-4-5-12v-20q0-8 5-12-5-4-5-12v-20q0-8 5-12-5-4-5-12v-20q0-8 5-12-5-4-5-12v-20q0-8 5-12-5-4-5-12v-15q0-6-6-6t-6 6v15q0 8-5 12 5 4 5 12' transform='translate(0 100) rotate(90 400 0)'/%3E%3C!-- Bottom edge clouds --%3E%3Cpath d='M350 390q8 0 12 5 4-5 12-5h15q6 0 6 6t-6 6h-15q-8 0-12 5-4-5-12-5h-20q-8 0-12 5-4-5-12-5h-20q-8 0-12 5-4-5-12-5h-20q-8 0-12 5-4-5-12-5h-20q-8 0-12 5-4-5-12-5h-20q-8 0-12 5-4-5-12-5h-15q-6 0-6-6t6-6h15q8 0 12-5 4 5 12 5'/%3E%3C!-- Left edge clouds --%3E%3Cpath d='M10 350q-5 8-10 12-5-4-10-12v-15q0-6-6-6t-6 6v15q0 8-5 12 5 4 5 12v20q0 8-5 12 5 4 5 12v20q0 8-5 12 5 4 5 12v20q0 8-5 12 5 4 5 12v20q0 8-5 12 5 4 5 12v15q0 6 6 6t6-6v-15q0-8 5-12-5-4-5-12' transform='translate(0 -100) rotate(-90 0 400)'/%3E%3C!-- Corner clouds for smooth transitions --%3E%3Cpath d='M30 30q-10-2-15-8-2 10-8 15 6 5 8 15 5-6 15-8-10-2-15-8 5-6 15-8z' opacity='0.8'/%3E%3Cpath d='M370 30q10-2 15-8 2 10 8 15-6 5-8 15-5-6-15-8 10-2 15-8-5-6-15-8z' opacity='0.8'/%3E%3Cpath d='M370 370q10 2 15 8 2-10 8-15-6-5-8-15-5 6-15 8 10 2 15 8-5 6-15 8z' opacity='0.8'/%3E%3Cpath d='M30 370q-10 2-15 8-2-10-8-15 6-5 8-15 5 6 15 8-10 2-15 8 5 6 15 8z' opacity='0.8'/%3E%3C/g%3E%3C/svg%3E") 100 / 100px round`,
      };
    case "wave":
      // Stylized water wave border - flowing concentric waves on all sides
      return {
        border: `3px solid transparent`,
        borderRadius: "0",
        boxShadow: `0 6px 16px rgba(0,0,0,${shadowOpacity})`,
        padding: "20px",
        borderImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='400' viewBox='0 0 400 400'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-width='2' stroke-linecap='round'%3E%3C!-- Top waves --%3E%3Cpath d='M0 15Q20 5 40 15T80 15T120 15T160 15T200 15T240 15T280 15T320 15T360 15Q380 5 400 15' opacity='${opacity}'/%3E%3Cpath d='M0 25Q20 15 40 25T80 25T120 25T160 25T200 25T240 25T280 25T320 25T360 25Q380 15 400 25' opacity='${opacity * 0.7}'/%3E%3Cpath d='M0 35Q20 25 40 35T80 35T120 35T160 35T200 35T240 35T280 35T320 35T360 35Q380 25 400 35' opacity='${opacity * 0.5}'/%3E%3C!-- Right waves --%3E%3Cpath d='M385 0Q395 20 385 40T385 80T385 120T385 160T385 200T385 240T385 280T385 320T385 360Q395 380 385 400' opacity='${opacity}'/%3E%3Cpath d='M375 0Q385 20 375 40T375 80T375 120T375 160T375 200T375 240T375 280T375 320T375 360Q385 380 375 400' opacity='${opacity * 0.7}'/%3E%3Cpath d='M365 0Q375 20 365 40T365 80T365 120T365 160T365 200T365 240T365 280T365 320T365 360Q375 380 365 400' opacity='${opacity * 0.5}'/%3E%3C!-- Bottom waves --%3E%3Cpath d='M400 385Q380 395 360 385T320 385T280 385T240 385T200 385T160 385T120 385T80 385T40 385Q20 395 0 385' opacity='${opacity}'/%3E%3Cpath d='M400 375Q380 385 360 375T320 375T280 375T240 375T200 375T160 375T120 375T80 375T40 375Q20 385 0 375' opacity='${opacity * 0.7}'/%3E%3Cpath d='M400 365Q380 375 360 365T320 365T280 365T240 365T200 365T160 365T120 365T80 365T40 365Q20 375 0 365' opacity='${opacity * 0.5}'/%3E%3C!-- Left waves --%3E%3Cpath d='M15 400Q5 380 15 360T15 320T15 280T15 240T15 200T15 160T15 120T15 80T15 40Q5 20 15 0' opacity='${opacity}'/%3E%3Cpath d='M25 400Q15 380 25 360T25 320T25 280T25 240T25 200T25 160T25 120T25 80T25 40Q15 20 25 0' opacity='${opacity * 0.7}'/%3E%3Cpath d='M35 400Q25 380 35 360T35 320T35 280T35 240T35 200T35 160T35 120T35 80T35 40Q25 20 35 0' opacity='${opacity * 0.5}'/%3E%3C/g%3E%3C/svg%3E") 100 / 100px round`,
      };
    case "bamboo":
      // Bamboo border - slender stalks with segments on all sides
      return {
        border: `3px solid transparent`,
        borderRadius: "4px",
        boxShadow: `0 2px 8px rgba(0,0,0,${shadowOpacity})`,
        padding: "22px",
        borderImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='400' viewBox='0 0 400 400'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' opacity='${opacity}'%3E%3C!-- Top bamboo stalks --%3E%3Cg stroke-width='3'%3E%3Cpath d='M20 5v35M60 2v38M100 5v35M140 2v38M180 5v35M220 2v38M260 5v35M300 2v38M340 5v35M380 2v38'/%3E%3C/g%3E%3Cg stroke-width='1.5'%3E%3Cpath d='M20 15h8M20 30h-8M60 12h10M60 28h-10M100 15h8M100 30h-8M140 12h10M140 28h-10M180 15h8M180 30h-8M220 12h10M220 28h-10M260 15h8M260 30h-8M300 12h10M300 28h-10M340 15h8M340 30h-8M380 12h10M380 28h-10'/%3E%3C/g%3E%3C!-- Right bamboo stalks --%3E%3Cg stroke-width='3'%3E%3Cpath d='M395 20h-35M398 60h-38M395 100h-35M398 140h-38M395 180h-35M398 220h-38M395 260h-35M398 300h-38M395 340h-35M398 380h-38'/%3E%3C/g%3E%3Cg stroke-width='1.5'%3E%3Cpath d='M385 20v8M370 20v-8M388 60v10M378 60v-10M385 100v8M370 100v-8M388 140v10M378 140v-10M385 180v8M370 180v-8M388 220v10M378 220v-10M385 260v8M370 260v-8M388 300v10M378 300v-10M385 340v8M370 340v-8M388 380v10M378 380v-10'/%3E%3C/g%3E%3C!-- Bottom bamboo stalks --%3E%3Cg stroke-width='3'%3E%3Cpath d='M380 395v-35M340 398v-38M300 395v-35M260 398v-38M220 395v-35M180 398v-38M140 395v-35M100 398v-38M60 395v-35M20 398v-38'/%3E%3C/g%3E%3Cg stroke-width='1.5'%3E%3Cpath d='M380 385h-8M380 370h8M340 388h-10M340 378h10M300 385h-8M300 370h8M260 388h-10M260 378h10M220 385h-8M220 370h8M180 388h-10M180 378h10M140 385h-8M140 370h8M100 388h-10M100 378h10M60 385h-8M60 370h8M20 388h-10M20 378h10'/%3E%3C/g%3E%3C!-- Left bamboo stalks --%3E%3Cg stroke-width='3'%3E%3Cpath d='M5 380h35M2 340h38M5 300h35M2 260h38M5 220h35M2 180h38M5 140h35M2 100h38M5 60h35M2 20h38'/%3E%3C/g%3E%3Cg stroke-width='1.5'%3E%3Cpath d='M15 380v-8M30 380v8M12 340v-10M22 340v10M15 300v-8M30 300v8M12 260v-10M22 260v10M15 220v-8M30 220v8M12 180v-10M22 180v10M15 140v-8M30 140v8M12 100v-10M22 100v10M15 60v-8M30 60v8M12 20v-10M22 20v10'/%3E%3C/g%3E%3C!-- Leaf accents --%3E%3Cg stroke-width='1' opacity='0.6'%3E%3Cpath d='M28 8q5 3 5 8M68 5q6 2 6 7M108 8q5 3 5 8M148 5q6 2 6 7M188 8q5 3 5 8M228 5q6 2 6 7M268 8q5 3 5 8M308 5q6 2 6 7M348 8q5 3 5 8M388 5q6 2 6 7'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E") 100 / 100px round`,
      };
    case "lattice":
      // Traditional Chinese lattice border - geometric intersecting patterns
      return {
        border: `2px solid ${accentColor}`,
        borderRadius: "0",
        boxShadow: `0 0 0 8px transparent, 0 0 0 10px ${accentColor}`,
        padding: "28px",
        borderImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='400' viewBox='0 0 400 400'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-width='2' opacity='${opacity}'%3E%3C!-- Corner lattice patterns - symmetrical --%3E%3Cg%3E%3C!-- Top-left corner --%3E%3Crect x='5' y='5' width='30' height='30'/%3E%3Crect x='10' y='10' width='20' height='20'/%3E%3Cpath d='M15 15h10M20 15v10M15 20h10M15 15v10'/%3E%3Cpath d='M5 20h10M5 25h10M25 5v10M30 5v10'/%3E%3C!-- Top-right corner --%3E%3Crect x='365' y='5' width='30' height='30'/%3E%3Crect x='370' y='10' width='20' height='20'/%3E%3Cpath d='M375 15h10M380 15v10M375 20h10M375 15v10'/%3E%3Cpath d='M385 20h10M385 25h10M365 5v10M370 5v10'/%3E%3C!-- Bottom-right corner --%3E%3Crect x='365' y='365' width='30' height='30'/%3E%3Crect x='370' y='370' width='20' height='20'/%3E%3Cpath d='M375 375h10M380 375v10M375 380h10M375 375v10'/%3E%3Cpath d='M385 380h10M385 375h10M365 385v10M370 385v10'/%3E%3C!-- Bottom-left corner --%3E%3Crect x='5' y='365' width='30' height='30'/%3E%3Crect x='10' y='370' width='20' height='20'/%3E%3Cpath d='M15 375h10M20 375v10M15 380h10M15 375v10'/%3E%3Cpath d='M5 380h10M5 375h10M25 385v10M30 385v10'/%3E%3C/g%3E%3C!-- Edge lattice patterns --%3E%3C!-- Top edge --%3E%3Cpath d='M50 10h20M55 5v20M65 5v20M90 10h20M95 5v20M105 5v20M130 10h20M135 5v20M145 5v20M170 10h20M175 5v20M185 5v20M210 10h20M215 5v20M225 5v20M250 10h20M255 5v20M265 5v20M290 10h20M295 5v20M305 5v20M330 10h20M335 5v20M345 5v20' stroke-width='1.5'/%3E%3C!-- Right edge --%3E%3Cpath d='M390 50v20M385 55h20M385 65h20M390 90v20M385 95h20M385 105h20M390 130v20M385 135h20M385 145h20M390 170v20M385 175h20M385 185h20M390 210v20M385 215h20M385 225h20M390 250v20M385 255h20M385 265h20M390 290v20M385 295h20M385 305h20M390 330v20M385 335h20M385 345h20' stroke-width='1.5'/%3E%3C!-- Bottom edge --%3E%3Cpath d='M350 390h-20M345 385v20M335 385v20M310 390h-20M305 385v20M295 385v20M270 390h-20M265 385v20M255 385v20M230 390h-20M225 385v20M215 385v20M190 390h-20M185 385v20M175 385v20M150 390h-20M145 385v20M135 385v20M110 390h-20M105 385v20M95 385v20M70 390h-20M65 385v20M55 385v20' stroke-width='1.5'/%3E%3C!-- Left edge --%3E%3Cpath d='M10 350v-20M5 345h20M5 335h20M10 310v-20M5 305h20M5 295h20M10 270v-20M5 265h20M5 255h20M10 230v-20M5 225h20M5 215h20M10 190v-20M5 185h20M5 175h20M10 150v-20M5 145h20M5 135h20M10 110v-20M5 105h20M5 95h20M10 70v-20M5 65h20M5 55h20' stroke-width='1.5'/%3E%3C/g%3E%3C/svg%3E") 100 / 100px stretch`,
      };
    case "ruyi":
      // Ruyi scepter border - paired ruyi motifs at each corner following the sides
      return {
        border: `3px solid transparent`,
        borderRadius: "12px",
        boxShadow: `0 4px 16px rgba(0,0,0,${shadowOpacity}), inset 0 1px 0 rgba(255,255,255,0.2)`,
        padding: "28px",
        borderImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='400' viewBox='0 0 400 400'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-width='2.5' opacity='${opacity}' stroke-linecap='round' stroke-linejoin='round'%3E%3C!-- Top-left corner ruyi pair --%3E%3Cpath d='M10 35Q10 25 15 20Q20 15 30 15h20Q60 15 65 10Q65 15 70 15h20Q100 15 105 20Q110 25 110 35' fill='none'/%3E%3Cpath d='M35 10Q25 10 20 15Q15 20 15 30v20Q15 60 10 65Q15 65 15 70v20Q15 100 20 105Q25 110 35 110' fill='none'/%3E%3C!-- Top-right corner ruyi pair --%3E%3Cpath d='M390 35Q390 25 385 20Q380 15 370 15h-20Q340 15 335 10Q335 15 330 15h-20Q300 15 295 20Q290 25 290 35' fill='none'/%3E%3Cpath d='M365 10Q375 10 380 15Q385 20 385 30v20Q385 60 390 65Q385 65 385 70v20Q385 100 380 105Q375 110 365 110' fill='none'/%3E%3C!-- Bottom-right corner ruyi pair --%3E%3Cpath d='M390 365Q390 375 385 380Q380 385 370 385h-20Q340 385 335 390Q335 385 330 385h-20Q300 385 295 380Q290 375 290 365' fill='none'/%3E%3Cpath d='M365 390Q375 390 380 385Q385 380 385 370v-20Q385 340 390 335Q385 335 385 330v-20Q385 300 380 295Q375 290 365 290' fill='none'/%3E%3C!-- Bottom-left corner ruyi pair --%3E%3Cpath d='M10 365Q10 375 15 380Q20 385 30 385h20Q60 385 65 390Q65 385 70 385h20Q100 385 105 380Q110 375 110 365' fill='none'/%3E%3Cpath d='M35 390Q25 390 20 385Q15 380 15 370v-20Q15 340 10 335Q15 335 15 330v-20Q15 300 20 295Q25 290 35 290' fill='none'/%3E%3C!-- Connecting decorative elements --%3E%3Cg stroke-width='1.5' opacity='0.6'%3E%3C!-- Top --%3E%3Cpath d='M130 15Q135 10 145 10h30Q185 10 190 15M210 15Q215 10 225 10h30Q265 10 270 15'/%3E%3C!-- Right --%3E%3Cpath d='M385 130Q390 135 390 145v30Q390 185 385 190M385 210Q390 215 390 225v30Q390 265 385 270'/%3E%3C!-- Bottom --%3E%3Cpath d='M270 385Q265 390 255 390h-30Q215 390 210 385M190 385Q185 390 175 390h-30Q135 390 130 385'/%3E%3C!-- Left --%3E%3Cpath d='M15 270Q10 265 10 255v-30Q10 215 15 210M15 190Q10 185 10 175v-30Q10 135 15 130'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E") 100 / 100px stretch`,
      };
    default:
      return {
        border: "none",
        borderRadius: "0",
        boxShadow: "none",
        padding: "0",
      };
  }
}

/**
 * Generate SVG pattern for background overlay
 */
export function getPatternSvg(
  patternId: PatternId,
  accentColor: string,
  variant: "light" | "balanced" | "dark",
): string {
  if (!patternId || patternId === "none") {
    return "";
  }

  const opacity = variant === "dark" ? 0.08 : 0.05;
  const strokeOpacity = variant === "dark" ? 0.12 : 0.08;

  switch (patternId) {
    case "cloud":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='60' viewBox='0 0 80 60'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1.5' d='M30 15c-6 0-10 5-10 10s4 10 10 10c1 0 2 0 3-1 1 3 4 5 7 5 5 0 9-4 9-9 0-1 0-2-1-3 2-2 3-5 3-8 0-5-4-9-9-9-3 0-6 2-8 5-1-1-3-1-4 0z'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.7}' stroke-width='1.5' d='M15 35c-4 0-7 3-7 7s3 7 7 7c1 0 2 0 3-1 1 2 3 4 6 4 4 0 7-3 7-7 0-1 0-2-1-3 2-1 3-3 3-5 0-4-3-7-7-7-2 0-4 1-5 3-1 0-2-1-3-1zM55 38c-4 0-7 3-7 7s3 7 7 7c1 0 2 0 3-1 1 2 3 4 6 4 4 0 7-3 7-7 0-1 0-2-1-3 2-1 3-3 3-5 0-4-3-7-7-7-2 0-4 1-5 3-1 0-2-1-3-1z'/%3E%3C/svg%3E")`;
    case "wave":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='40' viewBox='0 0 100 40'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1.5' d='M0 15Q12.5 5 25 15T50 15T75 15T100 15'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.7}' stroke-width='1.5' d='M0 25Q12.5 15 25 25T50 25T75 25T100 25'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.5}' stroke-width='1' d='M0 32Q12.5 27 25 32T50 32T75 32T100 32'/%3E%3C/svg%3E")`;
    case "lattice":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' d='M0 30h60M30 0v60'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.6}' stroke-width='0.5' d='M15 15h30v30h-30z'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.4}' stroke-width='0.5' d='M20 20h20v20h-20zM10 10h5v5h-5zM45 10h5v5h-5zM10 45h5v5h-5zM45 45h5v5h-5z'/%3E%3C/svg%3E")`;
    case "plum-scatter":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'%3E%3Ccircle cx='40' cy='40' r='2'/%3E%3Ccircle cx='38' cy='36' r='1.5'/%3E%3Ccircle cx='42' cy='36' r='1.5'/%3E%3Ccircle cx='36' cy='42' r='1.5'/%3E%3Ccircle cx='44' cy='42' r='1.5'/%3E%3C/g%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity * 0.7}'%3E%3Ccircle cx='15' cy='20' r='1.8'/%3E%3Ccircle cx='13' cy='17' r='1.2'/%3E%3Ccircle cx='17' cy='17' r='1.2'/%3E%3Ccircle cx='13' cy='22' r='1.2'/%3E%3Ccircle cx='17' cy='22' r='1.2'/%3E%3C/g%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity * 0.7}'%3E%3Ccircle cx='65' cy='60' r='1.8'/%3E%3Ccircle cx='63' cy='57' r='1.2'/%3E%3Ccircle cx='67' cy='57' r='1.2'/%3E%3Ccircle cx='63' cy='62' r='1.2'/%3E%3Ccircle cx='67' cy='62' r='1.2'/%3E%3C/g%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity * 0.5}'%3E%3Ccircle cx='25' cy='65' r='1.5'/%3E%3Ccircle cx='70' cy='25' r='1.5'/%3E%3C/g%3E%3C/svg%3E")`;
    case "rain":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='80' viewBox='0 0 40 80'%3E%3Cg stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' fill='none' stroke-linecap='round'%3E%3Cpath d='M10 0v25'/%3E%3Cpath d='M20 10v30'/%3E%3Cpath d='M30 5v20'/%3E%3Cpath d='M5 40v25'/%3E%3Cpath d='M15 35v30'/%3E%3Cpath d='M25 45v20'/%3E%3Cpath d='M35 40v25'/%3E%3C/g%3E%3C/svg%3E")`;
    case "bamboo":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='50' height='100' viewBox='0 0 50 100'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}'%3E%3Cpath stroke-width='2' d='M25 0v100'/%3E%3Cpath stroke-width='1.5' d='M25 20h12M25 40h-12M25 60h12M25 80h-12'/%3E%3Cpath stroke-width='1' d='M20 20v20M30 40v20'/%3E%3C/g%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.5}' stroke-width='0.5'%3E%3Cpath d='M15 10l10 10M35 30l-10 10M15 50l10 10M35 70l-10 10'/%3E%3C/g%3E%3C/svg%3E")`;
    case "lantern":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='100' viewBox='0 0 80 100'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1.5'%3E%3Cellipse cx='40' cy='50' rx='15' ry='20'/%3E%3Cpath d='M40 30v-10M40 70v10M28 50h24'/%3E%3Cpath d='M40 20l-3 3h6zM40 80l-3-3h6z'/%3E%3C/g%3E%3Cpath fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}' d='M37 48h6v4h-6z'/%3E%3C/svg%3E")`;
    case "snow":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' stroke-linecap='round'%3E%3Cpath d='M30 15v30M18 30h24M22 20l16 20M38 20l-16 20'/%3E%3Cpath d='M30 15l-3 5M30 15l3 5M30 45l-3-5M30 45l3-5M18 30l5 3M18 30l5-3M42 30l-5 3M42 30l-5-3'/%3E%3C/g%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'%3E%3Ccircle cx='12' cy='12' r='2'/%3E%3Ccircle cx='48' cy='48' r='1.8'/%3E%3Ccircle cx='52' cy='15' r='1.5'/%3E%3Ccircle cx='15' cy='52' r='1.5'/%3E%3C/g%3E%3C/svg%3E")`;
    case "lotus":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1.5'%3E%3Cpath d='M40 25c-6 12-6 24 0 30 6-6 6-18 0-30z'/%3E%3Cpath d='M28 32c0 12 6 18 12 18M52 32c0 12-6 18-12 18'/%3E%3Cpath d='M34 28c-2 8 0 15 6 15M46 28c2 8 0 15-6 15'/%3E%3C/g%3E%3Ccircle cx='40' cy='40' r='4' fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'/%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity * 0.5}'%3E%3Ccircle cx='38' cy='38' r='1'/%3E%3Ccircle cx='42' cy='38' r='1'/%3E%3Ccircle cx='38' cy='42' r='1'/%3E%3Ccircle cx='42' cy='42' r='1'/%3E%3C/g%3E%3C/svg%3E")`;
    case "chrysanthemum":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='70' height='70' viewBox='0 0 70 70'%3E%3Ccircle cx='35' cy='35' r='6' fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'/%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' stroke-linecap='round'%3E%3Cpath d='M35 15v12M35 43v12M15 35h12M43 35h12'/%3E%3Cpath d='M22 22l8.5 8.5M39.5 39.5l8.5 8.5M48 22l-8.5 8.5M30.5 30.5l-8.5-8.5'/%3E%3Cpath d='M48 48l-8.5-8.5M30.5 39.5l-8.5 8.5M22 48l8.5-8.5M39.5 30.5l8.5-8.5'/%3E%3C/g%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity * 0.6}'%3E%3Ccircle cx='35' cy='18' r='2'/%3E%3Ccircle cx='35' cy='52' r='2'/%3E%3Ccircle cx='18' cy='35' r='2'/%3E%3Ccircle cx='52' cy='35' r='2'/%3E%3C/g%3E%3C/svg%3E")`;
    default:
      return "";
  }
}

/**
 * Generate CSS for texture overlay
 */
export function getTextureStyles(
  textureId: TextureId,
  variant: "light" | "balanced" | "dark",
): {
  backgroundImage: string;
  backgroundBlendMode: string;
  backgroundSize?: string;
} {
  if (!textureId || textureId === "none") {
    return {
      backgroundImage: "none",
      backgroundBlendMode: "normal",
    };
  }

  const opacity = variant === "dark" ? 0.15 : 0.1;
  const grainOpacity = variant === "dark" ? 0.2 : 0.12;

  switch (textureId) {
    case "paper":
      // Rice paper texture - enhanced visibility with more pronounced fibers
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200' viewBox='0 0 200 200'%3E%3Cfilter id='paper-noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.2' numOctaves='5' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23paper-noise)' opacity='${grainOpacity}'/%3E%3Cg opacity='${opacity}'%3E%3Cpath d='M20 30l50 3M80 50l40-5M10 80l35 4M140 20l45 3M50 120l55-4M160 90l35 3M25 160l50 2M120 170l60-3M15 110l40 2M100 140l45-2' stroke='%23000' stroke-width='0.5' fill='none'/%3E%3Cpath d='M5 50l30 1M70 25l35 2M45 95l40-2M130 75l40 2M20 145l35 2M95 165l45-1' stroke='%23000' stroke-width='0.3' fill='none' opacity='0.6'/%3E%3C/g%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
        backgroundSize: "200px 200px",
      };
    case "silk":
      // Enhanced silk weave with visible sheen pattern
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 20 20'%3E%3Cpath fill='%23000' fill-opacity='${opacity * 1.2}' d='M0 0h10v10H0zM10 10h10v10H10z'/%3E%3Cpath stroke='%23fff' stroke-opacity='${opacity * 0.8}' stroke-width='0.5' d='M0 5h20M0 15h20M5 0v20M15 0v20' fill='none'/%3E%3Cpath stroke='%23000' stroke-opacity='${opacity * 0.6}' stroke-width='0.3' d='M2 2l6 6M12 2l6 6M2 12l6 6M12 12l6 6' fill='none'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };
    case "stone":
      // Enhanced ink stone with more visible grain
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Cfilter id='stone-grain'%3E%3CfeTurbulence type='turbulence' baseFrequency='0.8' numOctaves='5'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23stone-grain)' opacity='${grainOpacity * 1.5}'/%3E%3Cg opacity='${opacity * 1.2}'%3E%3Cpath d='M10 15c25 8 40 20 65 15M20 40c20 12 35 5 55 12M15 65c30-8 45 8 75 5M25 85c20-5 40 3 60-2' stroke='%23000' stroke-width='0.8' fill='none'/%3E%3Cpath d='M5 25c15 5 25 10 40 8M50 55c12 6 25 2 35 8M30 75c18-4 30 4 45 2' stroke='%23000' stroke-width='0.5' fill='none' opacity='0.7'/%3E%3C/g%3E%3C/svg%3E")`,
        backgroundBlendMode: "overlay",
        backgroundSize: "100px 100px",
      };
    case "bamboo":
      // Woven bamboo mat with weave texture
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='30' height='30' viewBox='0 0 30 30'%3E%3Cpath fill='%23000' fill-opacity='${opacity}' d='M0 0h15v3H0zM15 15h15v3H15zM0 15h3v15H0zM15 0h3v15h-3z'/%3E%3Cpath fill='%23000' fill-opacity='${opacity * 0.5}' d='M6 6h3v3H6zM21 6h3v3h-3zM6 21h3v3H6zM21 21h3v3h-3z'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };
    case "cloud":
      // Chinese auspicious cloud texture - flowing and stylized
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140' viewBox='0 0 140 140'%3E%3Cg fill='%23000' fill-opacity='${opacity * 1.3}'%3E%3C!-- Main cloud forms --%3E%3Cpath d='M70 35c-12 0-20 8-20 18 0 3 1 6 2 8-4 3-7 8-7 13 0 9 7 16 16 16h28c11 0 20-9 20-20 0-8-5-15-12-18 0-2 0-4 0-5 0-11-10-20-22-20-1 0-3 0-5 1z'/%3E%3C!-- Decorative cloud wisps --%3E%3Cpath d='M30 75c-7 0-13 6-13 13s6 13 13 13c2 0 4-1 5-2 3 4 7 7 13 7 8 0 15-7 15-15 0-3-1-5-3-8 3-2 5-5 7-8-7-4-14-6-22-6-5 0-10 2-15 6z' opacity='0.7'/%3E%3Cpath d='M95 80c-7 0-13 6-13 13s6 13 13 13c2 0 4-1 5-2 3 4 7 7 13 7 8 0 15-7 15-15 0-3-1-5-3-8 3-2 5-5 7-8-7-4-14-6-22-6-5 0-10 2-15 6z' opacity='0.7'/%3E%3C!-- Flowing wisps --%3E%3Cpath d='M45 25q-5 0-8 3t-3 7q0 5 3 8 2 2 5 3-2 3-2 6 0 5 4 8 3 3 8 3 4 0 7-2 2 3 6 3 5 0 8-3 3-4 3-8 0-3-2-6 3-1 5-3 3-3 3-8 0-4-3-7t-8-3q-3 0-6 2-1-2-4-3-3-2-7-2z' opacity='0.5'/%3E%3Cpath d='M100 30q-5 0-8 3t-3 7q0 5 3 8 2 2 5 3-2 3-2 6 0 5 4 8 3 3 8 3 4 0 7-2 2 3 6 3 5 0 8-3 3-4 3-8 0-3-2-6 3-1 5-3 3-3 3-8 0-4-3-7t-8-3q-3 0-6 2-1-2-4-3-3-2-7-2z' opacity='0.5'/%3E%3C/g%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
        backgroundSize: "140px 140px",
      };
    case "water":
      // Water ripple with concentric circles
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'%3E%3Cg fill='none' stroke='%23000' stroke-opacity='${opacity}' stroke-width='0.8'%3E%3Ccircle cx='60' cy='60' r='45'/%3E%3Ccircle cx='60' cy='60' r='35'/%3E%3Ccircle cx='60' cy='60' r='25'/%3E%3Ccircle cx='60' cy='60' r='15'/%3E%3C/g%3E%3Cg fill='none' stroke='%23000' stroke-opacity='${opacity * 0.6}' stroke-width='0.5'%3E%3Ccircle cx='60' cy='60' r='50'/%3E%3Ccircle cx='60' cy='60' r='40'/%3E%3Ccircle cx='60' cy='60' r='30'/%3E%3Ccircle cx='60' cy='60' r='20'/%3E%3Ccircle cx='60' cy='60' r='10'/%3E%3C/g%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
        backgroundSize: "120px 120px",
      };
    case "frost":
      // Enhanced frost crystal pattern with more visibility
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cg fill='none' stroke='%23000' stroke-opacity='${opacity * 1.8}' stroke-width='0.8' stroke-linecap='round'%3E%3Cpath d='M40 10v60M10 40h60M20 20l40 40M60 20l-40 40'/%3E%3Cpath d='M40 10l-6 10M40 10l6 10M40 70l-6-10M40 70l6-10M10 40l10 6M10 40l10-6M70 40l-10 6M70 40l-10-6'/%3E%3Cpath d='M20 20l7 7M60 20l-7 7M60 60l-7-7M20 60l7-7' stroke-width='0.6'/%3E%3C/g%3E%3Cg fill='%23fff' fill-opacity='${opacity * 2.5}' stroke='%23000' stroke-opacity='${opacity * 1.2}' stroke-width='0.5'%3E%3Ccircle cx='40' cy='40' r='4'/%3E%3Ccircle cx='20' cy='20' r='2.5'/%3E%3Ccircle cx='60' cy='20' r='2.5'/%3E%3Ccircle cx='20' cy='60' r='2.5'/%3E%3Ccircle cx='60' cy='60' r='2.5'/%3E%3C/g%3E%3Cg fill='%23fff' fill-opacity='${opacity * 1.5}' stroke='none'%3E%3Ccircle cx='40' cy='15' r='1.5'/%3E%3Ccircle cx='40' cy='65' r='1.5'/%3E%3Ccircle cx='15' cy='40' r='1.5'/%3E%3Ccircle cx='65' cy='40' r='1.5'/%3E%3C/g%3E%3C/svg%3E")`,
        backgroundBlendMode: "overlay",
        backgroundSize: "80px 80px",
      };
    default:
      return {
        backgroundImage: "none",
        backgroundBlendMode: "normal",
      };
  }
}

/**
 * Generate complete visual layer styles for PDF
 */
export function generatePdfVisualStyles(
  patternId: PatternId,
  textureId: TextureId,
  borderId: BorderId,
  accentColor: string,
  variant: "light" | "balanced" | "dark",
): {
  containerBorder: ReturnType<typeof getBorderStyles>;
  patternOverlay: string;
  textureOverlay: ReturnType<typeof getTextureStyles>;
} {
  return {
    containerBorder: getBorderStyles(borderId, accentColor, variant),
    patternOverlay: getPatternSvg(patternId, accentColor, variant),
    textureOverlay: getTextureStyles(textureId, variant),
  };
}
