// Read-only HTTP diagnosis. Never treats an HTTP error as proof of absence.
const base=process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL;
const secret=process.env.SUPABASE_SECRET_KEY;
const path='products/d7812509-2cd4-4480-be1c-632f7f91ca76/538746fe-20a0-4518-b3d1-72b088b2b141.png';
const headers={apikey:secret};
if(secret && !secret.startsWith('sb_secret_'))headers.Authorization=`Bearer ${secret}`;
for(const [name,endpoint,auth] of [
  ['bucket','/storage/v1/bucket/product-images',true],
  ['public_object',`/storage/v1/object/public/product-images/${path}`,false],
  ['backend_object',`/storage/v1/object/authenticated/product-images/${path}`,true],
]){
  try{
    const response=await fetch(`${base}${endpoint}`,{method:'GET',headers:auth?headers:{},signal:AbortSignal.timeout(30000)});
    const body=response.ok?{}:await response.json().catch(()=>({}));
    const reason=/^(Object not found|The resource was not found)$/i.test(body.message??'')?'Object not found':'UNCLASSIFIED';
    console.log(JSON.stringify({check:name,http:response.status,...(!response.ok?{reason}:{} )}));
  }catch{console.log(JSON.stringify({check:name,status:'NETWORK_FAILURE'}));process.exitCode=1;}
}
