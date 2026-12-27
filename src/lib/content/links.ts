export function isWebUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function isLogoSource(value: string): boolean {
  return isWebUrl(value) || /^\/(?!\/)[^\s\\]+$/.test(value);
}
