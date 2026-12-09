export const demo = new URLSearchParams(location.search).get('mode') === 'demo';
const endpoint='https://qinghe-env-d0gzjtmlc3ed3d7bc-1511310047.ap-shanghai.app.tcloudbase.com/zhixun-service';
const key='zhixun-cloud-session-v1';
export function rememberSession(token) {
  if (token) sessionStorage.setItem(key,token);
  else sessionStorage.removeItem(key);
}
export function cloudFetch(path, method, body, signal) {
  const token=sessionStorage.getItem(key);
  return fetch(endpoint,{
    method:'POST', credentials:'omit', signal,
    headers:{'Content-Type':'application/json',...(token ? {'X-Zhixun-Session':token} : {})},
    body:JSON.stringify({path,method,body:body || {}})
  });
}
export async function loadPhoto(image,path) {
  try {
    const response=await cloudFetch(path,'GET');
    if (!response.ok) throw Error();
    const {src}=await response.json();
    if (!src?.startsWith('data:image/jpeg;base64,')) throw Error();
    image.src=src;
  } catch { image.dispatchEvent(new Event('error')); }
}
