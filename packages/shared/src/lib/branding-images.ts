import { assertPersistableImageUrl } from './utils';
export function assertBrandingImageUrl(value: string): string {
  const url=assertPersistableImageUrl(value);
  if(!url || url.length>2048 || /^(data|blob):/i.test(url))throw new Error('Envie o logo/favicon ao Storage antes de salvar.');
  if(url.startsWith('https://')){const parsed=new URL(url);if(!parsed.hostname||parsed.username||parsed.password)throw new Error('URL de branding inválida.');return url;}
  // Existing resolver supports root-relative assets, not bare bucket paths.
  if(/^\/(?!\/)[a-zA-Z0-9/_.-]+$/.test(url)&&!url.split('/').includes('..'))return url;
  throw new Error('Use uma URL HTTPS do Storage ou um caminho local válido para o branding.');
}
