import { assertPersistableImageUrl } from './utils';
import {supabase} from '../integrations/supabase/client';

export function assertCategoryImagePath(value: string): string {
  const path=assertPersistableImageUrl(value);
  if(!path || path.length>2048 || /^(data|blob):/i.test(path))throw new Error('Envie a imagem da categoria ao Storage antes de salvar.');
  if(/^https?:\/\//i.test(path)){const url=new URL(path);if(url.username||url.password)throw new Error('URL de imagem inválida.');return path;}
  if(!/^[a-zA-Z0-9/_-][a-zA-Z0-9/_.-]*$/.test(path)||path.startsWith('//')||path.split('/').includes('..'))throw new Error('Caminho de imagem inválido.');
  return path;
}

// Undefined preserves an unchanged legacy image when editing other fields.
export async function prepareCategoryImage(value: string, original?: string | null): Promise<string | null | undefined> {
  if(value===original && /^data:/i.test(value))return undefined;
  if(!value.trim())return null;
  if(!/^data:/i.test(value))return assertCategoryImagePath(value);
  const match=/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if(!match)throw new Error('Imagem de categoria inválida.');
  let binary:string;
  try{binary=atob(match[2]!);}catch{throw new Error('Imagem de categoria inválida.');}
  if(!binary.length||binary.length>5242880)throw new Error('A imagem deve ter até 5 MB.');
  const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  const ext=({ 'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'} as Record<string,string>)[match[1]!]!;
  const mime=match[1]!;
  const path=`categories/${crypto.randomUUID()}.${ext}`;
  const {error}=await supabase.storage.from('product-images').upload(path,new Blob([bytes],{type:mime}),{contentType:mime,upsert:false});
  if(error)throw new Error('Não foi possível enviar a imagem ao Storage. Tente novamente; a categoria não foi salva.');
  return assertCategoryImagePath(path);
}
