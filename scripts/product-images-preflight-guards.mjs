import {readFile} from 'node:fs/promises';
import {X509Certificate} from 'node:crypto';

export async function validateCA(path){
  if(!path)throw Error('CA required');
  const pem=await readFile(path,'utf8');
  if(!pem.includes('-----BEGIN CERTIFICATE-----'))throw Error('Invalid CA PEM');
  const certificate=new X509Certificate(pem);
  if(!certificate.ca)throw Error('CA certificate required');
  return true;
}

export function requireReadSQL(sql){
  if(typeof sql!=='string'||!/^SELECT\s/i.test(sql))throw Error('Write blocked');
}

export function requireReadHTTP(method){
  if(!['GET','HEAD'].includes(method.toUpperCase()))throw Error('Write blocked');
}
