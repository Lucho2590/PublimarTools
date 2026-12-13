/**
 * Secretos navideños que se pueden encontrar. El `id` se guarda en el
 * progreso del usuario (localStorage): no renombrar.
 */
export type TSecretId = "nevada" | "santa" | "jojojo" | "reno" | "estrella" | "fuegos" | "reyes";

export interface ISecret {
  id: TSecretId;
  emoji: string;
  title: string;
  /** Pista que se ve mientras no lo encontraste. */
  hint: string;
  /** Texto del aviso cuando lo encontrás. */
  foundText: string;
}

export const SECRETS: ISecret[] = [
  {
    id: "santa",
    emoji: "🎅",
    title: "Papá Noel volando",
    hint: "Dicen que anda dando vueltas por la pantalla…",
    foundText: "Te dejó un regalo en el menú 🎁",
  },
  {
    id: "nevada",
    emoji: "❄️",
    title: "Nevada",
    hint: "Algo pasa si le insistís al logo",
    foundText: "¡Que nieve, que nieve!",
  },
  {
    id: "jojojo",
    emoji: "🔔",
    title: "La palabra mágica",
    hint: "Tipeá la risa de Papá Noel (fuera de un campo de texto)",
    foundText: "¡Llueven regalos!",
  },
  {
    id: "reno",
    emoji: "🦌",
    title: "Reno escondido",
    hint: "Cada tanto alguien espía desde abajo de la pantalla",
    foundText: "¡Lo agarraste! Seguí atento, vuelve a aparecer",
  },
  {
    id: "estrella",
    emoji: "⭐",
    title: "Lluvia de adornos",
    hint: "La estrella de tu arbolito esconde algo",
    foundText: "¡Llueven adornos!",
  },
  {
    id: "fuegos",
    emoji: "🎆",
    title: "Fuegos artificiales",
    hint: "Volvé el 31 a la noche",
    foundText: "¡Feliz año nuevo!",
  },
  {
    id: "reyes",
    emoji: "👑",
    title: "Los Reyes Magos",
    hint: "El 5 y 6 de enero, Papá Noel no viene solo… o no viene",
    foundText: "¡Felices Reyes!",
  },
];
