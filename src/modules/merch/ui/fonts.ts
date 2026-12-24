import { Alfa_Slab_One, Anton, Archivo_Black, Bebas_Neue, Black_Ops_One, Fredoka, Graduate, Montserrat, Pacifico, Permanent_Marker, Playfair_Display, Space_Mono } from "next/font/google";
import type { Decoration } from "../domain/schema";

// Self-hosted by Next at build time, so text looks the same on every device and in the 3D preview.
const archivo = Archivo_Black({ weight: "400", subsets: ["latin"], display: "swap", preload: false });
const anton = Anton({ weight: "400", subsets: ["latin"], display: "swap", preload: false });
const bebas = Bebas_Neue({ weight: "400", subsets: ["latin"], display: "swap", preload: false });
const montserrat = Montserrat({ weight: "800", subsets: ["latin"], display: "swap", preload: false });
const fredoka = Fredoka({ weight: "700", subsets: ["latin"], display: "swap", preload: false });
const graduate = Graduate({ weight: "400", subsets: ["latin"], display: "swap", preload: false });
const alfa = Alfa_Slab_One({ weight: "400", subsets: ["latin"], display: "swap", preload: false });
const playfair = Playfair_Display({ weight: "800", subsets: ["latin"], display: "swap", preload: false });
const blackOps = Black_Ops_One({ weight: "400", subsets: ["latin"], display: "swap", preload: false });
const spaceMono = Space_Mono({ weight: "700", subsets: ["latin"], display: "swap", preload: false });
const pacifico = Pacifico({ weight: "400", subsets: ["latin"], display: "swap", preload: false });
const marker = Permanent_Marker({ weight: "400", subsets: ["latin"], display: "swap", preload: false });

export interface DecorationFont { label: string; family: string; weight: number }

export const FONTS: Record<Decoration["font"], DecorationFont> = {
  block: { label: "Block", family: `${archivo.style.fontFamily}, 'Arial Black', sans-serif`, weight: 400 },
  impact: { label: "Impact", family: `${anton.style.fontFamily}, Impact, sans-serif`, weight: 400 },
  condensed: { label: "Condensed", family: `${bebas.style.fontFamily}, 'Arial Narrow', sans-serif`, weight: 400 },
  sans: { label: "Modern sans", family: `${montserrat.style.fontFamily}, Arial, sans-serif`, weight: 800 },
  rounded: { label: "Rounded", family: `${fredoka.style.fontFamily}, Verdana, sans-serif`, weight: 700 },
  varsity: { label: "Varsity", family: `${graduate.style.fontFamily}, Rockwell, serif`, weight: 400 },
  slab: { label: "Slab", family: `${alfa.style.fontFamily}, Rockwell, serif`, weight: 400 },
  serif: { label: "Serif", family: `${playfair.style.fontFamily}, Georgia, serif`, weight: 800 },
  stencil: { label: "Stencil", family: `${blackOps.style.fontFamily}, Impact, sans-serif`, weight: 400 },
  mono: { label: "Typewriter", family: `${spaceMono.style.fontFamily}, 'Courier New', monospace`, weight: 700 },
  script: { label: "Script", family: `${pacifico.style.fontFamily}, 'Brush Script MT', cursive`, weight: 400 },
  marker: { label: "Marker", family: `${marker.style.fontFamily}, 'Comic Sans MS', cursive`, weight: 400 },
};
