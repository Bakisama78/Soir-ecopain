// Outils communs aux fonctions serveur de « Ce soir ? »
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

export const APP_URL = 'https://bakisama78.github.io/Soir-ecopain/';

// Clé secrète du projet (accès complet) : jamais envoyée au navigateur
function secretKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    if (keys.default) return keys.default;
  } catch (_) { /* ancien format */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}

export const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

// Secrets rangés dans le coffre de la base (Vault), gardés en mémoire
let cache: Record<string, string> | null = null;
export async function appSecrets(force = false): Promise<Record<string, string>> {
  if (cache && !force) return cache;
  const { data, error } = await admin.rpc('svc_secrets');
  if (error) throw new Error('secrets : ' + error.message);
  cache = (data || {}) as Record<string, string>;
  return cache;
}

export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Max-Age': '86400',
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function clientIp(req: Request): string {
  return (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'inconnu';
}

// ---------- Dates en français, dans le fuseau de chaque personne ----------
function safeTz(tz: string | null | undefined): string {
  try {
    if (tz) { new Intl.DateTimeFormat('fr-FR', { timeZone: tz }); return tz; }
  } catch (_) { /* fuseau inconnu */ }
  return 'Europe/Paris';
}

function partsIn(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, min: +o.minute };
}

export function fmtHour(iso: string, tz?: string): string {
  const p = partsIn(new Date(iso), safeTz(tz));
  return p.h + 'h' + (p.min ? String(p.min).padStart(2, '0') : '');
}

// « Ce soir · 20h30 », « Demain · 21h », « Samedi 3 janv. · 20h »
export function fmtWhen(iso: string, tzIn?: string, now = new Date()): string {
  const tz = safeTz(tzIn);
  const d = new Date(iso);
  const a = partsIn(d, tz);
  const b = partsIn(now, tz);
  const diff = Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d)) / 864e5);
  let day: string;
  if (diff === 0) day = a.h >= 17 ? 'Ce soir' : 'Aujourd’hui';
  else if (diff === 1) day = 'Demain';
  else if (diff === -1) day = 'Hier';
  else {
    const s = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'short' }).format(d);
    day = s.charAt(0).toUpperCase() + s.slice(1);
  }
  return `${day} · ${fmtHour(iso, tz)}`;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
export const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export const TYPES: Record<string, { e: string; l: string }> = {
  posee: { e: '🛋️', l: 'Soirée posée' },
  sortie: { e: '🍻', l: 'Sortie' },
};
