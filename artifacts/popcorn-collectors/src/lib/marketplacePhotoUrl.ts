const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

export function marketplacePhotoUrl(url: string, size: 'full' | 'thumbnail' = 'full') {
  const withVariant = size === 'thumbnail' && /\/api\/(?:marketplace|collectors)\/listing-photos\//.test(url)
    ? `${url}${url.includes('?') ? '&' : '?'}variant=thumbnail`
    : url;
  return withVariant.startsWith('/') ? `${basePath}${withVariant}` : withVariant;
}
