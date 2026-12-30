import type { Device } from "../../shared/protocol";

/**
 * Manda el puntero principal, no el nombre del navegador: con «Sitio para
 * computadora» un celular se anuncia como computadora, pero se sigue tocando.
 */
export const thisDevice = (): Device => matchMedia("(pointer: coarse)").matches ? "phone" : "pc";

export const DEVICE_NAMES: Record<Device, string> = { phone: "Celular", pc: "Computadora" };
