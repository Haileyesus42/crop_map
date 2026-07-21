import { Rng } from "./rng.js";

export const MALE_FIRST_NAMES = [
  "Abebe", "Kebede", "Tesfaye", "Getachew", "Dawit", "Yonas", "Mulugeta", "Solomon",
  "Tewodros", "Girma", "Alemayehu", "Bekele", "Haile", "Assefa", "Fikru", "Berhanu",
  "Tsegaye", "Wondwossen", "Yohannes", "Samuel", "Daniel", "Nathnael", "Bereket", "Elias",
  "Henok", "Kidus", "Mesfin", "Mekonnen", "Tadesse", "Zelalem", "Amanuel", "Biniam",
  "Dereje", "Ephrem", "Fasil", "Gebremedhin", "Habtamu", "Isayas", "Kaleb", "Lemma",
  "Meles", "Nahom", "Robel", "Sisay", "Tekle", "Worku", "Yared", "Zerihun", "Abraham", "Andualem",
] as const;

export const FEMALE_FIRST_NAMES = [
  "Hana", "Selamawit", "Meron", "Ruth", "Tigist", "Almaz", "Bethlehem", "Chaltu",
  "Desta", "Eden", "Feven", "Genet", "Hiwot", "Kidist", "Lensa", "Mahlet",
  "Nardos", "Rahel", "Saba", "Tsion", "Wubit", "Yordanos", "Zewditu", "Aster",
  "Bezawit", "Emebet", "Frehiwot", "Helen", "Konjit", "Lidya", "Martha", "Netsanet",
  "Rediet", "Selam", "Tirunesh", "Yeshi", "Zufan", "Abeba", "Birtukan", "Dinknesh",
  "Etenesh", "Firehiwot", "Haregewoin", "Meskerem", "Sara", "Tizita", "Meaza", "Rahwa", "Senait", "Wintana",
] as const;

export const FATHER_NAMES = [
  "Alemu", "Tesfaye", "Bekele", "Mulugeta", "Girma", "Haile", "Assefa", "Tadesse",
  "Kebede", "Abebe", "Gebre", "Wolde", "Yimer", "Desta", "Fikadu", "Getahun",
  "Kassa", "Lemma", "Mengistu", "Negash", "Regassa", "Shiferaw", "Tefera", "Worku",
  "Zewde", "Ayele", "Belay", "Chane", "Demissie", "Endale", "Feyissa", "Gizaw",
  "Hailu", "Kifle", "Melese", "Nigatu", "Sisay", "Tilahun", "Yohannes", "Zerfu",
] as const;

export function randomPersonName(rng: Rng): { name: string; gender: "male" | "female" } {
  const gender = rng.bool(0.55) ? "male" : "female";
  const first = gender === "male" ? rng.pick(MALE_FIRST_NAMES) : rng.pick(FEMALE_FIRST_NAMES);
  const father = rng.pick(FATHER_NAMES);
  return { name: `${first} ${father}`, gender };
}

export function slugifyName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ".");
}

export function emailFor(name: string, domain: string, rng: Rng): string {
  return `${slugifyName(name)}${rng.int(1, 98)}@${domain}`;
}
