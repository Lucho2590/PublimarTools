import React from "react";

/**
 * Catálogo de adornos del arbolito.
 *
 * Cada adorno se dibuja centrado en (0, 0) dentro de un cuadrado de ~26
 * unidades (los "de piso" son más grandes). Los clásicos son SVG propios; los
 * temáticos combinan SVG propios (bolas, pokébola, snitch...) con emojis.
 *
 * El `type` es lo que se guarda en Firestore: NO renombrar los existentes
 * (los árboles ya decorados dejarían de mostrarlos).
 */

export type TOrnamentZone = "tree" | "floor";

export type TOrnamentCategory = "clasicos" | "disney" | "hp" | "pelis" | "piso";

export const ORNAMENT_CATEGORIES: { id: TOrnamentCategory; label: string; emoji: string }[] = [
  { id: "clasicos", label: "Clásicos", emoji: "🎄" },
  { id: "disney", label: "Disney", emoji: "🏰" },
  { id: "hp", label: "Harry Potter", emoji: "⚡" },
  { id: "pelis", label: "Pelis & Juegos", emoji: "🎮" },
  { id: "piso", label: "Bajo el árbol", emoji: "🎁" },
];

export interface IOrnamentDef {
  type: string;
  label: string;
  category: TOrnamentCategory;
  zone: TOrnamentZone;
  render: () => React.ReactNode;
}

/* ---------------- piezas de dibujo ---------------- */

function Hook() {
  return (
    <>
      <path d="M0 -15 q-3 -4 0 -6 q3 2 0 6" stroke="#a3a3a3" strokeWidth={0.9} fill="none" />
      <rect x={-3} y={-14.5} width={6} height={4} rx={1} fill="#d4a017" />
    </>
  );
}

function Shine({ r = 11 }: { r?: number }) {
  return (
    <ellipse
      cx={-r * 0.38}
      cy={-r * 0.38}
      rx={r * 0.22}
      ry={r * 0.32}
      fill="#fff"
      opacity={0.55}
      transform={`rotate(35 ${-r * 0.38} ${-r * 0.38})`}
    />
  );
}

function Ball({ color, dark }: { color: string; dark: string }) {
  return (
    <g>
      <Hook />
      <circle r={11} fill={color} />
      <path d="M-11 0 A11 11 0 0 0 11 0 A11 7 0 0 1 -11 0" fill={dark} opacity={0.35} />
      <Shine />
    </g>
  );
}

/** Bola con una franja horizontal (colores de las casas de Hogwarts). */
function BandBall({ color, band }: { color: string; band: string }) {
  const h = 3.4;
  const w = Math.sqrt(121 - h * h).toFixed(2);
  return (
    <g>
      <Hook />
      <circle r={11} fill={color} />
      <path
        d={`M-${w} -${h} L${w} -${h} A11 11 0 0 1 ${w} ${h} L-${w} ${h} A11 11 0 0 1 -${w} -${h} Z`}
        fill={band}
      />
      <Shine />
    </g>
  );
}

function Bulb({ color }: { color: string }) {
  return (
    <g>
      <rect x={-2.5} y={-12} width={5} height={5} rx={1} fill="#4b5563" />
      <ellipse
        cx={0}
        cy={0}
        rx={5.5}
        ry={8}
        fill={color}
        className="xmas-bulb"
        style={{ "--bulb-color": color } as React.CSSProperties}
      />
      <ellipse cx={-2} cy={-3} rx={1.4} ry={2.6} fill="#fff" opacity={0.55} />
    </g>
  );
}

function Emoji({ char, size = 25 }: { char: string; size?: number }) {
  return (
    <text
      x={0}
      y={0}
      fontSize={size}
      textAnchor="middle"
      dominantBaseline="central"
      style={{ fontFamily: '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif' }}
    >
      {char}
    </text>
  );
}

function Star({ fill = "#facc15", r = 13 }: { fill?: string; r?: number }) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    return `${(Math.cos(a) * rr).toFixed(2)},${(Math.sin(a) * rr).toFixed(2)}`;
  }).join(" ");
  return (
    <g>
      <polygon points={pts} fill={fill} stroke="#ca8a04" strokeWidth={1} strokeLinejoin="round" className="xmas-star-glow" />
    </g>
  );
}

function CandyCane() {
  return (
    <g>
      <path d="M3 13 V-4 a5 5 0 0 0 -10 0" stroke="#fff" strokeWidth={4.5} fill="none" strokeLinecap="round" />
      <path
        d="M3 13 V-4 a5 5 0 0 0 -10 0"
        stroke="#dc2626"
        strokeWidth={4.5}
        fill="none"
        strokeLinecap="round"
        strokeDasharray="3 3"
      />
    </g>
  );
}

/** Bola negra con orejas redondas (la clásica de los parques). */
function MouseEars({ bow }: { bow?: boolean }) {
  return (
    <g>
      <circle cx={-9} cy={-8} r={6.5} fill="#111827" />
      <circle cx={9} cy={-8} r={6.5} fill="#111827" />
      <circle cx={0} cy={3} r={10} fill="#111827" />
      <Shine r={10} />
      {bow && (
        <g transform="translate(0 -9)">
          <path d="M0 0 L-8 -5 L-8 5 Z M0 0 L8 -5 L8 5 Z" fill="#dc2626" />
          <circle r={2.4} fill="#dc2626" />
          <circle cx={-5} cy={-1} r={0.9} fill="#fff" />
          <circle cx={5} cy={1} r={0.9} fill="#fff" />
          <circle cx={-6} cy={2.5} r={0.8} fill="#fff" />
          <circle cx={6} cy={-2.5} r={0.8} fill="#fff" />
        </g>
      )}
    </g>
  );
}

/** Pelotita dorada con alas. */
function GoldenSnitch() {
  return (
    <g>
      <path d="M-5 -2 C-12 -12 -22 -10 -24 -6 C-18 -6 -12 -2 -5 2 Z" fill="#f8fafc" stroke="#cbd5e1" strokeWidth={0.6} />
      <path d="M-8 -3 L-20 -7 M-8 -1 L-18 -4" stroke="#cbd5e1" strokeWidth={0.5} />
      <path d="M5 -2 C12 -12 22 -10 24 -6 C18 -6 12 -2 5 2 Z" fill="#f8fafc" stroke="#cbd5e1" strokeWidth={0.6} />
      <path d="M8 -3 L20 -7 M8 -1 L18 -4" stroke="#cbd5e1" strokeWidth={0.5} />
      <circle r={6.5} fill="#eab308" stroke="#a16207" strokeWidth={0.6} />
      <path d="M-6.5 0 Q0 3 6.5 0" stroke="#a16207" strokeWidth={0.6} fill="none" />
      <Shine r={6.5} />
    </g>
  );
}

function RoundGlasses() {
  return (
    <g>
      <circle cx={-6.5} cy={0} r={5.2} fill="#e0f2fe" fillOpacity={0.5} stroke="#1f2937" strokeWidth={1.6} />
      <circle cx={6.5} cy={0} r={5.2} fill="#e0f2fe" fillOpacity={0.5} stroke="#1f2937" strokeWidth={1.6} />
      <path d="M-1.4 -0.5 Q0 -2 1.4 -0.5" stroke="#1f2937" strokeWidth={1.4} fill="none" />
      <path d="M-11.6 -1 L-14 -4 M11.6 -1 L14 -4" stroke="#1f2937" strokeWidth={1.3} />
      <path d="M-1 -13 L-4 -7 L-1 -7 L-3 -2 L3 -9 L0 -9 L2 -13 Z" fill="#facc15" stroke="#ca8a04" strokeWidth={0.4} />
    </g>
  );
}

function WizardHat() {
  return (
    <g>
      <path d="M-13 9 Q0 4 13 9 Q4 6 2 -2 Q0 -10 6 -14 Q-4 -12 -5 -3 Q-6 5 -13 9 Z" fill="#78350f" stroke="#451a03" strokeWidth={0.8} />
      <path d="M-4 2 Q-1 0 3 2" stroke="#451a03" strokeWidth={0.9} fill="none" />
      <path d="M-2 -3 Q0 -4 2 -3" stroke="#451a03" strokeWidth={0.8} fill="none" />
      <ellipse cx={0} cy={9.5} rx={14} ry={3} fill="#92400e" stroke="#451a03" strokeWidth={0.8} />
    </g>
  );
}

function Pokeball() {
  return (
    <g>
      <Hook />
      <circle r={11} fill="#f8fafc" stroke="#111827" strokeWidth={1.2} />
      <path d="M-11 0 A11 11 0 0 1 11 0 Z" fill="#ef4444" stroke="#111827" strokeWidth={1.2} />
      <path d="M-11 0 H11" stroke="#111827" strokeWidth={2.2} />
      <circle r={3.6} fill="#f8fafc" stroke="#111827" strokeWidth={1.6} />
      <Shine />
    </g>
  );
}

function Saber({ color }: { color: string }) {
  return (
    <g transform="rotate(-40)">
      <rect x={-1.8} y={-16} width={3.6} height={20} rx={1.8} fill={color} className="xmas-saber" style={{ "--bulb-color": color } as React.CSSProperties} />
      <rect x={-1} y={-15} width={2} height={18} rx={1} fill="#fff" opacity={0.8} />
      <rect x={-2.6} y={4} width={5.2} height={10} rx={1} fill="#6b7280" />
      <rect x={-2.6} y={6} width={5.2} height={1.4} fill="#111827" />
      <rect x={-2.6} y={9} width={5.2} height={1.4} fill="#111827" />
    </g>
  );
}

function StarShield() {
  return (
    <g>
      <circle r={12} fill="#dc2626" />
      <circle r={9.2} fill="#f8fafc" />
      <circle r={6.6} fill="#dc2626" />
      <circle r={4.6} fill="#1d4ed8" />
      <Star fill="#f8fafc" r={4} />
      <Shine r={12} />
    </g>
  );
}

function GoldRing() {
  return (
    <g>
      <ellipse rx={9} ry={9} fill="none" stroke="#eab308" strokeWidth={3.4} className="xmas-star-glow" />
      <ellipse rx={9} ry={9} fill="none" stroke="#fef08a" strokeWidth={0.8} strokeDasharray="2 3" />
    </g>
  );
}

function Gift({ box, ribbon }: { box: string; ribbon: string }) {
  return (
    <g>
      <rect x={-15} y={-8} width={30} height={22} rx={1.5} fill={box} />
      <rect x={-17} y={-13} width={34} height={7} rx={1.5} fill={box} stroke="#00000022" />
      <rect x={-2.5} y={-13} width={5} height={27} fill={ribbon} />
      <path d="M0 -13 C-10 -24 -15 -14 0 -13 C15 -14 10 -24 0 -13" fill={ribbon} stroke="#00000033" strokeWidth={0.6} />
    </g>
  );
}

/* ---------------- catálogo ---------------- */

const tree = (
  type: string,
  label: string,
  category: TOrnamentCategory,
  render: () => React.ReactNode,
): IOrnamentDef => ({ type, label, category, zone: "tree", render });

const floor = (type: string, label: string, render: () => React.ReactNode): IOrnamentDef => ({
  type,
  label,
  category: "piso",
  zone: "floor",
  render,
});

const emoji = (char: string, size?: number) => () => <Emoji char={char} size={size} />;

export const ORNAMENTS: IOrnamentDef[] = [
  // Clásicos
  tree("ball-red", "Bola roja", "clasicos", () => <Ball color="#dc2626" dark="#7f1d1d" />),
  tree("ball-gold", "Bola dorada", "clasicos", () => <Ball color="#eab308" dark="#854d0e" />),
  tree("ball-blue", "Bola azul", "clasicos", () => <Ball color="#2563eb" dark="#1e3a8a" />),
  tree("ball-silver", "Bola plateada", "clasicos", () => <Ball color="#cbd5e1" dark="#475569" />),
  tree("ball-purple", "Bola violeta", "clasicos", () => <Ball color="#9333ea" dark="#581c87" />),
  tree("ball-pink", "Bola rosa", "clasicos", () => <Ball color="#ec4899" dark="#831843" />),
  tree("bulb-red", "Lucecita roja", "clasicos", () => <Bulb color="#ef4444" />),
  tree("bulb-yellow", "Lucecita amarilla", "clasicos", () => <Bulb color="#facc15" />),
  tree("bulb-blue", "Lucecita celeste", "clasicos", () => <Bulb color="#38bdf8" />),
  tree("bulb-green", "Lucecita verde", "clasicos", () => <Bulb color="#4ade80" />),
  tree("star", "Estrella", "clasicos", () => <Star />),
  tree("candy-cane", "Bastón de caramelo", "clasicos", () => <CandyCane />),
  tree("bell", "Campanita", "clasicos", emoji("🔔")),
  tree("bow", "Moño", "clasicos", emoji("🎀")),
  tree("snowflake", "Copo de nieve", "clasicos", emoji("❄️")),
  tree("cookie", "Galletita", "clasicos", emoji("🍪")),
  tree("sock", "Media", "clasicos", emoji("🧦")),
  tree("angel", "Angelito", "clasicos", emoji("👼")),
  tree("lollipop", "Chupetín", "clasicos", emoji("🍭")),
  tree("candy", "Caramelo", "clasicos", emoji("🍬")),
  tree("santa", "Papá Noel", "clasicos", emoji("🎅")),
  tree("mistletoe", "Muérdago", "clasicos", emoji("🌿")),

  // Disney
  tree("mouse-ears", "Bola con orejitas", "disney", () => <MouseEars />),
  tree("mouse-ears-bow", "Orejitas con moño", "disney", () => <MouseEars bow />),
  tree("castle", "Castillo", "disney", emoji("🏰")),
  tree("glass-slipper", "Zapatito de cristal", "disney", emoji("👠")),
  tree("magic-lamp", "Lámpara mágica", "disney", emoji("🪔")),
  tree("genie", "Genio", "disney", emoji("🧞")),
  tree("poison-apple", "Manzana roja", "disney", emoji("🍎")),
  tree("enchanted-rose", "Rosa encantada", "disney", emoji("🌹")),
  tree("ice-crystal", "Cristal de hielo", "disney", emoji("💎")),
  tree("mermaid", "Sirenita", "disney", emoji("🧜‍♀️")),
  tree("clownfish", "Pececito payaso", "disney", emoji("🐠")),
  tree("lion-king", "Rey león", "disney", emoji("🦁")),
  tree("flying-elephant", "Elefantito volador", "disney", emoji("🐘")),
  tree("crown", "Corona de princesa", "disney", emoji("👑")),
  tree("pumpkin-carriage", "Calabaza mágica", "disney", emoji("🎃")),
  tree("fairy", "Hada", "disney", emoji("🧚")),

  // Harry Potter
  tree("snitch", "Pelotita dorada", "hp", () => <GoldenSnitch />),
  tree("round-glasses", "Anteojos y rayo", "hp", () => <RoundGlasses />),
  tree("sorting-hat", "Sombrero seleccionador", "hp", () => <WizardHat />),
  tree("house-lion", "Bola león (rojo y dorado)", "hp", () => <BandBall color="#b91c1c" band="#facc15" />),
  tree("house-snake", "Bola serpiente (verde y plata)", "hp", () => <BandBall color="#15803d" band="#cbd5e1" />),
  tree("house-eagle", "Bola águila (azul y bronce)", "hp", () => <BandBall color="#1e3a8a" band="#b45309" />),
  tree("house-badger", "Bola tejón (amarillo y negro)", "hp", () => <BandBall color="#facc15" band="#1f2937" />),
  tree("owl", "Lechuza", "hp", emoji("🦉")),
  tree("wand", "Varita", "hp", emoji("🪄")),
  tree("broom", "Escoba voladora", "hp", emoji("🧹")),
  tree("lightning", "Rayo", "hp", emoji("⚡")),
  tree("stag", "Ciervo plateado", "hp", emoji("🦌")),
  tree("dragon", "Dragón", "hp", emoji("🐉")),
  tree("potion", "Poción", "hp", emoji("🧪")),
  tree("map", "Mapa del merodeador", "hp", emoji("📜")),
  tree("floating-candle", "Vela flotante", "hp", emoji("🕯️")),
  tree("train", "Tren de las 9¾", "hp", emoji("🚂")),

  // Pelis & Juegos
  tree("pokeball", "Pokébola", "pelis", () => <Pokeball />),
  tree("saber-blue", "Sable de luz azul", "pelis", () => <Saber color="#38bdf8" />),
  tree("saber-green", "Sable de luz verde", "pelis", () => <Saber color="#4ade80" />),
  tree("saber-red", "Sable de luz rojo", "pelis", () => <Saber color="#ef4444" />),
  tree("star-shield", "Escudo con estrella", "pelis", () => <StarShield />),
  tree("one-ring", "Anillo dorado", "pelis", () => <GoldRing />),
  tree("mushroom", "Hongo de poder", "pelis", emoji("🍄")),
  tree("game-controller", "Joystick", "pelis", emoji("🎮")),
  tree("space-ranger", "Cohete espacial", "pelis", emoji("🚀")),
  tree("cowboy", "Vaquero", "pelis", emoji("🤠")),
  tree("dino", "Dinosaurio", "pelis", emoji("🦖")),
  tree("spider", "Arañita", "pelis", emoji("🕷️")),
  tree("bat", "Murciélago", "pelis", emoji("🦇")),
  tree("hammer", "Martillo del trueno", "pelis", emoji("🔨")),
  tree("alien", "Marcianito", "pelis", emoji("👽")),
  tree("robot", "Robot", "pelis", emoji("🤖")),
  tree("ghost", "Fantasmita", "pelis", emoji("👻")),
  tree("unicorn", "Unicornio", "pelis", emoji("🦄")),

  // Bajo el árbol
  floor("gift-red", "Regalo rojo", () => <Gift box="#dc2626" ribbon="#facc15" />),
  floor("gift-blue", "Regalo azul", () => <Gift box="#2563eb" ribbon="#f8fafc" />),
  floor("gift-green", "Regalo verde", () => <Gift box="#16a34a" ribbon="#dc2626" />),
  floor("gift-purple", "Regalo violeta", () => <Gift box="#9333ea" ribbon="#f9a8d4" />),
  floor("snowman", "Muñeco de nieve", emoji("⛄", 36)),
  floor("reindeer", "Reno", emoji("🦌", 34)),
  floor("teddy", "Osito", emoji("🧸", 32)),
  floor("penguin", "Pingüino", emoji("🐧", 32)),
  floor("toy-train", "Trencito", emoji("🚂", 32)),
  floor("cat", "Gatito", emoji("🐈", 32)),
  floor("dog", "Perrito", emoji("🐕", 32)),
  floor("cider", "Sidra", emoji("🍾", 32)),
];

export const ORNAMENTS_BY_TYPE: Record<string, IOrnamentDef> = Object.fromEntries(
  ORNAMENTS.map((o) => [o.type, o]),
);
