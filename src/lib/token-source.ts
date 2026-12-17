export type TokenSource = {
  name: string | null;
  role: string | null;
};

export function getTokenSourceLabel(source: TokenSource) {
  if (!source.name) return "PIC event";

  const roleLabel =
    source.role === "asisten"
      ? "Asisten"
      : source.role === "pic"
        ? "PIC"
        : source.role === "admin"
          ? "Admin"
          : "Pengelola";

  return `${roleLabel}: ${source.name}`;
}