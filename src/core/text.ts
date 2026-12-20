// Exibe "Primeiro passo: levantar..." com a inicial minúscula, sem alterar o dado salvo.
export function lowerFirst(s: string): string {
  if (!s) return s;
  // Mantém siglas como "UBS" ou "PIX" intactas.
  if (s.length > 1 && s[1] === s[1].toUpperCase() && /[A-ZÀ-Ú]/.test(s[1])) return s;
  return s[0].toLocaleLowerCase('pt-BR') + s.slice(1);
}
