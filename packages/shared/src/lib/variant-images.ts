import { assertPersistableImageUrl } from './utils';
import {supabase} from '../integrations/supabase/client';
export function assertVariantImagePaths(values: string[]): string[] {
 if(values.length>4)throw new Error('Use no máximo 4 imagens na descrição.');
 return values.map(value=>{
  let path=value.trim();
  const base=(import.meta.env["VITE_SUPABASE_URL"] as string).replace(/\/$/,'');
  const prefix=base+'/storage/v1/object/public/product-images/';
  if(path.startsWith(prefix))path=decodeURIComponent(path.slice(prefix.length).split('?')[0]!);
  path=assertPersistableImageUrl(path);
  if(!path||path.length>2048||/^(data|blob):/i.test(path))throw new Error('Envie todas as imagens da descrição ao Storage antes de salvar.');
  if(path.startsWith('https://')){const u=new URL(path);if(!u.hostname||u.username||u.password)throw new Error('URL inválida.');return path;}
  if(!/^[a-zA-Z0-9_-][a-zA-Z0-9/_.-]*$/.test(path)||path.split('/').includes('..'))throw new Error('Caminho de imagem inválido.');
  return path;
 });
}
const completed=new Map<string,string>();
export async function prepareVariantImageList(values:string[],productId?:string):Promise<string[]> {
 if(values.length>4)throw new Error('Use no máximo 4 imagens na descrição.');
 const scope=productId??crypto.randomUUID();
 if(!/^[a-zA-Z0-9-]+$/.test(scope))throw new Error('Produto inválido.');
 // Validate every input before the first upload.
 const items=values.map(value=>{
  if(!/^data:/i.test(value))return {path:assertVariantImagePaths([value])[0]!};
  const m=/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(value);if(!m)throw new Error('Imagem inválida.');
  const raw=atob(m[2]!);if(!raw.length||raw.length>5242880)throw new Error('A imagem deve ter até 5 MB.');
  return {bytes:Uint8Array.from(raw,c=>c.charCodeAt(0)),mime:m[1]!,value};
 });
 const paths:string[]=[];
 for(const item of items){
  if(item.path){paths.push(item.path);continue;}
  const bytes=item.bytes!,mime=item.mime!;
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(n=>n.toString(16).padStart(2,'0')).join('');
  const cacheKey=`${productId??'new'}:${mime}:${digest}`;
  const cached=completed.get(cacheKey);if(cached){paths.push(cached);continue;}
  const ext=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'} as Record<string,string>)[mime];
  const path=`variants/${scope}/${crypto.randomUUID()}.${ext}`;
  const {error}=await supabase.storage.from('product-images').upload(path,new Blob([bytes],{type:mime}),{contentType:mime,upsert:false});
  if(error)throw new Error('Falha ao enviar imagem da descrição. O salvamento foi interrompido; tente novamente.');
  completed.set(cacheKey,path);paths.push(path);
 }
 return assertVariantImagePaths(paths);
}

export async function prepareVariantImages<T extends {imageUrl:string}>(variants:T[],productId:string):Promise<T[]> {
 const selected=variants.filter(v=>v.imageUrl.trim());
 const paths=await prepareVariantImageList(selected.map(v=>v.imageUrl),productId);
 let index=0;
 return variants.map(v=>({...v,imageUrl:v.imageUrl.trim()?paths[index++]! : ''}));
}
