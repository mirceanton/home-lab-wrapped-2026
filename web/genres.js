// Genre names for namespaces when the AI copy is off or skipped one: puns on real music genres.
// Keys are namespace names with common suffixes ("-system", "-ns") stripped. The raw name still
// shows underneath, so a miss here just means the namespace plays under its own name.
const PUNS = {
  ai: "Prompt-core",
  llm: "Prompt-core",
  media: "Stream-pop",
  monitoring: "Alert Metal",
  observability: "Alert Metal",
  downloads: "Arr-n-B",
  arr: "Arr-n-B",
  youtube: "Vlog Trap",
  network: "Packet Punk",
  networking: "Packet Punk",
  kube: "Kube-system of a Down",
  kubernetes: "Kube-system of a Down",
  flux: "Fluxstep",
  "home-automation": "Smart House",
  "home-assistant": "Smart House",
  home: "Smart House",
  storage: "Deep Disk Dub",
  database: "Postgres-rock",
  databases: "Postgres-rock",
  db: "Postgres-rock",
  backup: "Backup Vocals",
  backups: "Backup Vocals",
  auth: "Auth-tune",
  identity: "Auth-tune",
  security: "Zero Trust Punk",
  "cert-manager": "Cert-ified Gold",
  dns: "DNS Dub",
  games: "Chiptune",
  gaming: "Chiptune",
  selfhosted: "Self-hosted Indie",
  dev: "Lo-fi Dev Beats",
  development: "Lo-fi Dev Beats",
  tools: "Utility Folk",
  utilities: "Utility Folk",
  default: "Default Disco",
};

export function genrePun(namespace) {
  const key = String(namespace).toLowerCase().replace(/-(system|ns)$/, "");
  return Object.hasOwn(PUNS, key) ? PUNS[key] : "";
}
