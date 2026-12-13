// Protección contra DNS rebinding (requisito de la spec MCP para transporte
// HTTP): una página maliciosa puede hacer que el navegador le hable a
// localhost con un Host/Origin ajeno. Solo se aceptan hostnames de la lista.

function hostnameOf(value: string): string | undefined {
  try {
    return new URL(`http://${value}`).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

export function isAllowedHost(
  hostHeader: string | undefined,
  allowedHosts: readonly string[],
): boolean {
  if (!hostHeader) {
    return false;
  }
  const hostname = hostnameOf(hostHeader);
  return hostname !== undefined && allowedHosts.includes(hostname);
}

// Clientes no-navegador (Claude Code, SDKs) no mandan Origin: se aceptan.
export function isAllowedOrigin(
  originHeader: string | undefined,
  allowedHosts: readonly string[],
): boolean {
  if (!originHeader) {
    return true;
  }
  try {
    const hostname = new URL(originHeader).hostname.toLowerCase();
    return allowedHosts.includes(hostname);
  } catch {
    return false;
  }
}
