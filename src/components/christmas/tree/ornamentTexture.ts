import type React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as THREE from "three";
import type { IOrnamentDef } from "./ornaments";

/**
 * Convierte el dibujo 2D de un adorno (SVG/emoji del catálogo) en una textura
 * para usarlo como "sticker" (sprite) en el árbol 3D. Se cachea por tipo.
 */

const SIZE = 256;
const cache = new Map<string, THREE.Texture>();

export function ornamentTexture(def: IOrnamentDef): THREE.Texture {
  const hit = cache.get(def.type);
  if (hit) return hit;

  const half = def.zone === "floor" ? 24 : 18;
  const markup = renderToStaticMarkup(def.render() as React.ReactElement);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-half} ${-half} ${half * 2} ${half * 2}" ` +
    `width="${SIZE}" height="${SIZE}">${markup}</svg>`;

  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const img = new Image();
  img.onload = () => {
    canvas.getContext("2d")?.drawImage(img, 0, 0, SIZE, SIZE);
    texture.needsUpdate = true;
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  cache.set(def.type, texture);
  return texture;
}

/** Puntito redondo y difuso para los copos de nieve. */
let snowTexture: THREE.Texture | null = null;
export function snowflakeTexture(): THREE.Texture {
  if (snowTexture) return snowTexture;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,0.85)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  snowTexture = new THREE.CanvasTexture(c);
  return snowTexture;
}
