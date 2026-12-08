import { Resvg, initWasm } from 'npm:@resvg/resvg-wasm@2.6.2';
import { meetingCardSvg, meetingShareHtml } from '../../../worker/share-preview.js';
let resources: Promise<Uint8Array> | undefined;
function loadRenderer() {
  if (!resources) resources = (async () => {
    const [wasm,font] = await Promise.all([
      fetch('https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm'),
      fetch('https://raw.githubusercontent.com/google/fonts/main/ofl/notosanskr/NotoSansKR%5Bwght%5D.ttf'),
    ]);
    if (!wasm.ok || !font.ok) throw new Error('renderer-unavailable');
    await initWasm(await wasm.arrayBuffer());
    return new Uint8Array(await font.arrayBuffer());
  })().catch(error => { resources = undefined; throw error; });
  return resources;
}
Deno.serve(async request => {
  if (!['GET','HEAD'].includes(request.method)) return new Response('Method not allowed',{status:405});
  const url = new URL(request.url), id = url.searchParams.get('id');
  if (!id || !/^[a-f0-9]{32}$/.test(id)) return new Response('약속을 찾을 수 없어요.',{status:404});
  try {
    const key = Deno.env.get('SUPABASE_ANON_KEY')!;
    const response = await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/when2meet_public_preview',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({meeting_id:id})});
    if (!response.ok) throw new Error('preview-unavailable');
    const meeting = await response.json();
    if (!meeting) return new Response('약속을 찾을 수 없어요.',{status:404});
    if (url.searchParams.get('image') === '1') {
      const font = await loadRenderer();
      const renderer = new Resvg(meetingCardSvg(meeting),{font:{fontBuffers:[font],loadSystemFonts:false,defaultFontFamily:'Noto Sans KR'}});
      try {
        const rendered = renderer.render();
        try { return new Response(request.method==='HEAD'?null:rendered.asPng(),{headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=60'}}); }
        finally { rendered.free(); }
      } finally { renderer.free(); }
    }
    url.searchParams.delete('image');
    const image = new URL(url); image.searchParams.set('image','1');
    return new Response(request.method==='HEAD'?null:meetingShareHtml(meeting,url.href,image.href),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'}});
  } catch { return new Response('미리보기를 불러오지 못했어요.',{status:503,headers:{'Retry-After':'30'}}); }
});
