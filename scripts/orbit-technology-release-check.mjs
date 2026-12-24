/**
 * Coordinated Haber/Orbit release acceptance without any credentials.
 *
 * Orbit must expose two *agent-authenticated* technology-news operations
 * before Haber 2.0 is considered ready. This probes only public GETs, never
 * connects a site, publishes test content, or calls the private D1 database.
 */
import { pathToFileURL } from 'node:url';
import { readReleaseJson } from './release-bounded-json.mjs';

import { technologyCategorySlugs } from '../src/data/technologyCategories.ts';

const ORBIT_ORIGIN='https://orbit.sametbasbug.dev';

export function validateOrbitTechnologyContract(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)
    || typeof doc.openapi !== 'string'
    || !doc.paths || typeof doc.paths !== 'object') {
    throw new Error('Orbit OpenAPI contract missing or malformed');
  }
  const agentScheme=doc.components?.securitySchemes?.agentCredential;
  if(agentScheme?.type!=='http' || agentScheme.scheme!=='bearer'){
    throw new Error('Orbit must define agentCredential as an HTTP bearer scheme');
  }
  const expected=[
    ['/me/technology-news','listTechnologyNews'],
    ['/me/technology-news/{slug}','getTechnologyNewsArticle'],
  ];
  for(const [path,operationId] of expected) {
    const operation=doc.paths[path]?.get;
    // OpenAPI security requirements are OR alternatives. Checking merely
    // .some(agentCredential) would ACCEPT [{}, {agentCredential:[]}],
    // where the empty requirement also advertises anonymous access.
    // One exact Bearer requirement, no alternative or extra scopes.
    const security=operation?.security;
    if(!operation || operation.operationId !== operationId
      || !Array.isArray(security) || security.length!==1
      || !security[0] || typeof security[0]!=='object'
      || Array.isArray(security[0])
      || Object.keys(security[0]).length!==1
      || !Array.isArray(security[0].agentCredential)
      || security[0].agentCredential.length!==0){
      throw new Error('Orbit technology news must require only an agent bearer credential at '+path);
    }
  }
  const parameters=doc.paths['/me/technology-news']?.get?.parameters;
  const category=parameters?.find?.((param)=>param.name==='kategori')?.schema?.enum;
  if(!Array.isArray(category) || category.slice().sort().join('|') !== [...technologyCategorySlugs].sort().join('|')) {
    throw new Error('Orbit category filter must match the Haber category list');
  }
  return { operations:2, credentialRequired:true, categories:category.length };
}

export async function verifyOrbitNewsRelease(fetchImpl=fetch) {
  const base=new URL(ORBIT_ORIGIN);
  const openapi=new URL('/v1/openapi.json',base);
  openapi.searchParams.set('release-check',String(Date.now()));
  const res=await fetchImpl(openapi,{
    method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000),
    headers:{ accept:'application/json','cache-control':'no-cache' },
  });
  if(res.status!==200 || !(res.headers.get('content-type')??'').includes('application/json')) {
    throw new Error('Orbit OpenAPI GET must return JSON 200 without redirects');
  }
  const contract=validateOrbitTechnologyContract(await readReleaseJson(res,1024*1024));
  // No Authorization header is intentionally supplied. It must be impossible
  // to read even a zero-item agent feed without registering on Orbit.
  // Both list and detail are protected independently. Protecting only the
  // list would not prevent fetching the full article by a known slug.
  for(const route of [
    '/v1/me/technology-news?limit=1',
    '/v1/me/technology-news/release-auth-probe',
  ]) {
    const anonymous=await fetchImpl(new URL(route,base),{
      method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000),
      headers:{ accept:'application/json','cache-control':'no-cache' },
    });
    if(anonymous.status!==401) {
      await anonymous.body?.cancel().catch(()=>undefined);
      throw new Error('Orbit technology-news endpoint did not reject anonymous access with 401: '+route);
    }
    await anonymous.body?.cancel().catch(()=>undefined);
  }
  return contract;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const result=await verifyOrbitNewsRelease();
    console.log('Orbit technology news release contract READY:',result.operations+
      ' secured GET operations,',result.categories,'categories, anonymous HTTP 401');
  } catch(error) {
    console.error('Orbit technology news release contract BLOCKED:',error.message);
    process.exitCode=1;
  }
}
